/* ============================================================================
 * Lisek i Zaczarowana Polana — Kroniki | Hybrid WebGL2 Engine (v4.0.0)
 * Zero-dependency WebGL2 multi-texture sprite batcher, organic GPU terrain &
 * live animated river water shader, 1/3-scale FBO multiply lighting + bloom,
 * pre-baked procedural spell/pickup stamps, dynamic damage-text atlas, and
 * full webglcontextlost/restored recovery.
 * ============================================================================ */
(function (global) {
  'use strict';

  const TAU = Math.PI * 2;
  const MAX_QUADS = 4096;
  const FLOATS_PER_VERT = 11; // x, y, u, v, r, g, b, a, texSlot, fxParam, mode
  const VERTS_PER_QUAD = 4;
  const INDICES_PER_QUAD = 6;
  const LIGHT_SCALE = 1 / 3;

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function mod(n, m) {
    return ((n % m) + m) % m;
  }

  function isImageReady(img) {
    return !!(img && img.complete && img.naturalWidth > 0 && img.naturalHeight > 0);
  }

  function parseColorRGB(str, out) {
    const o = out || [1, 1, 1];
    if (!str || typeof str !== 'string') { o[0] = 1; o[1] = 1; o[2] = 1; return o; }
    if (str.charCodeAt(0) === 35) { // '#'
      if (str.length === 7) {
        o[0] = parseInt(str.slice(1, 3), 16) / 255;
        o[1] = parseInt(str.slice(3, 5), 16) / 255;
        o[2] = parseInt(str.slice(5, 7), 16) / 255;
        return o;
      }
      if (str.length === 4) {
        o[0] = (parseInt(str[1], 16) * 17) / 255;
        o[1] = (parseInt(str[2], 16) * 17) / 255;
        o[2] = (parseInt(str[3], 16) * 17) / 255;
        return o;
      }
    }
    const m = str.match(/\d+(\.\d+)?/g);
    if (m && m.length >= 3) {
      o[0] = Number(m[0]) / 255;
      o[1] = Number(m[1]) / 255;
      o[2] = Number(m[2]) / 255;
      return o;
    }
    o[0] = 1; o[1] = 1; o[2] = 1;
    return o;
  }

  const COLOR_CACHE = Object.create(null);
  function getColorRGB(str) {
    const k = str || '#ffffff';
    let c = COLOR_CACHE[k];
    if (!c) {
      c = parseColorRGB(k, [1, 1, 1]);
      COLOR_CACHE[k] = c;
    }
    return c;
  }

  // ============================================================================
  // GLSL ES 3.00 SHADERS
  // ============================================================================

  const TERRAIN_VS = `#version 300 es
precision highp float;
in vec2 a_pos;
out vec2 v_screen;
void main() {
  v_screen = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}`;

  const TERRAIN_FS = `#version 300 es
precision highp float;

in vec2 v_screen;
out vec4 outColor;

uniform sampler2D u_bgTex;
uniform sampler2D u_subTex;
uniform vec2 u_camPos;
uniform vec2 u_viewSize;
uniform vec2 u_tileSize;
uniform float u_time;
uniform int u_biome;   // 0=meadow, 1=autumn, 2=crystal, 3=frost, 4=sky
uniform int u_pass;    // 0=full, 1=sky_void, 2=sky_islands
uniform int u_cellCount;
uniform vec4 u_cells[24];   // ox, oy, r1, r2
uniform int u_mergeCount;
uniform vec4 u_merges[24];  // x1, y1, x2, y2
uniform int u_quality;      // 0=low, 1=medium, 2=ultra
uniform float u_dayProgress;
uniform int u_wLightCount;
uniform vec4 u_wLightPos[12]; // wx, wy, radius, intensity
uniform vec3 u_wLightCol[12]; // r, g, b

// Exact O(1) C1-continuous Warped Marching-Arc Truchet SDF matching LisekVFX.meadowFieldGrad / frostFieldGrad
int truchetBit(int vx, int vy, vec4 f0, vec4 f1, float bias) {
  if (vx == 0 && vy == 0) return 0;
  if (vx == 1 && vy == 0) return 0;
  if (vx == 0 && vy == 1) return 0;
  if (vx == 1 && vy == 1) return 1;
  float fx = float(vx);
  float fy = float(vy);
  float v = sin(fx * f0.x + fy * f0.y + 0.55)
          + 0.72 * cos(fx * f0.z - fy * f0.w + 1.95)
          + 0.48 * sin(fx * f1.x + fy * f1.y + 3.80)
          + 0.34 * cos(fx * f1.z - fy * f1.w + 0.90);
  return v >= bias ? 1 : 0;
}

void evalTruchetField(
  vec2 pos, float T, float rot, vec2 shift,
  float w1A, float w1F1, float w1F2, float w2A, float w2F1, float w2F2,
  vec4 f0, vec4 f1, float bias,
  out float sd, out vec2 nrm
) {
  float rc = cos(rot);
  float rs = sin(rot);
  vec2 s = pos + shift;
  vec2 r = vec2(s.x * rc - s.y * rs, s.x * rs + s.y * rc);

  float a1 = r.y * w1F1 + 0.72;
  float a2 = r.x * w1F2 - 0.64;
  float b1 = r.x * w2F1 + r.y * w2F2 + 1.55;
  float b2 = r.x * w2F2 - r.y * w2F1 + 2.85;
  vec2 q = vec2(
    r.x + w1A * sin(a1) + w2A * cos(b1),
    r.y + w1A * cos(a2) + w2A * sin(b2)
  );

  float k00 = 1.0 - w2A * w2F1 * sin(b1);
  float k01 = w1A * w1F1 * cos(a1) - w2A * w2F2 * sin(b1);
  float k10 = -w1A * w1F2 * sin(a2) + w2A * w2F2 * cos(b2);
  float k11 = 1.0 - w2A * w2F1 * cos(b2);
  float j00 = k00 * rc + k01 * rs;
  float j01 = -k00 * rs + k01 * rc;
  float j10 = k10 * rc + k11 * rs;
  float j11 = -k10 * rs + k11 * rc;

  vec2 tf = floor(q / T);
  int tx = int(tf.x);
  int ty = int(tf.y);
  vec2 u = q / T - tf;

  int mask = truchetBit(tx, ty, f0, f1, bias)
           + truchetBit(tx + 1, ty, f0, f1, bias) * 2
           + truchetBit(tx, ty + 1, f0, f1, bias) * 4
           + truchetBit(tx + 1, ty + 1, f0, f1, bias) * 8;

  float sdQ = 9999.0;
  vec2 nq = vec2(0.0, 1.0);

  if (mask == 0) {
    sdQ = -9999.0;
  } else if (mask == 15) {
    sdQ = 9999.0;
  } else if (mask == 1 || mask == 14) {
    float rad = max(length(u), 1e-6);
    float sgn = (mask == 1) ? -1.0 : 1.0;
    sdQ = (rad - 0.5) * T * sgn;
    nq = (u / rad) * sgn;
  } else if (mask == 2 || mask == 13) {
    vec2 d = u - vec2(1.0, 0.0);
    float rad = max(length(d), 1e-6);
    float sgn = (mask == 2) ? -1.0 : 1.0;
    sdQ = (rad - 0.5) * T * sgn;
    nq = (d / rad) * sgn;
  } else if (mask == 4 || mask == 11) {
    vec2 d = u - vec2(0.0, 1.0);
    float rad = max(length(d), 1e-6);
    float sgn = (mask == 4) ? -1.0 : 1.0;
    sdQ = (rad - 0.5) * T * sgn;
    nq = (d / rad) * sgn;
  } else if (mask == 8 || mask == 7) {
    vec2 d = u - vec2(1.0, 1.0);
    float rad = max(length(d), 1e-6);
    float sgn = (mask == 8) ? -1.0 : 1.0;
    sdQ = (rad - 0.5) * T * sgn;
    nq = (d / rad) * sgn;
  } else if (mask == 3 || mask == 12) {
    float sgn = (mask == 3) ? -1.0 : 1.0;
    sdQ = (u.y - 0.5) * T * sgn;
    nq = vec2(0.0, sgn);
  } else if (mask == 5 || mask == 10) {
    float sgn = (mask == 5) ? -1.0 : 1.0;
    sdQ = (u.x - 0.5) * T * sgn;
    nq = vec2(sgn, 0.0);
  } else {
    bool flip = sin(float(tx) * 2.13 + float(ty) * 3.47 + 0.9) >= 0.0;
    vec2 c1 = flip ? vec2(1.0, 0.0) : vec2(0.0, 0.0);
    vec2 c2 = flip ? vec2(0.0, 1.0) : vec2(1.0, 1.0);
    float insideSgn = ((!flip && mask == 9) || (flip && mask == 6)) ? -1.0 : 1.0;
    vec2 d1 = u - c1;
    vec2 d2 = u - c2;
    float r1 = max(length(d1), 1e-6);
    float r2 = max(length(d2), 1e-6);
    if (r1 < r2) {
      sdQ = (r1 - 0.5) * T * insideSgn;
      nq = (d1 / r1) * insideSgn;
    } else {
      sdQ = (r2 - 0.5) * T * insideSgn;
      nq = (d2 / r2) * insideSgn;
    }
  }

  vec2 wg = vec2(nq.x * j00 + nq.y * j10, nq.x * j01 + nq.y * j11);
  float gmag = max(0.55, length(wg));
  sd = sdQ / gmag;
  nrm = wg / gmag;
}

void meadowField(vec2 pos, out float sd, out vec2 nrm) {
  evalTruchetField(
    pos, 720.0, 0.463, vec2(165.0, 245.0),
    122.0, 0.00122, 0.00116, 32.0, 0.00080, 0.00182,
    vec4(0.84, 0.52, 0.58, 0.92), vec4(1.31, 1.07, 1.79, 1.43), 0.06,
    sd, nrm
  );
}

void frostField(vec2 pos, out float sd, out vec2 nrm) {
  evalTruchetField(
    pos, 700.0, -0.56, vec2(205.0, 215.0),
    112.0, 0.00130, 0.00124, 28.0, 0.00088, 0.00190,
    vec4(0.54, 0.87, 0.91, 0.53), vec4(1.11, 1.36, 1.47, 1.82), 0.08,
    sd, nrm
  );
}

float sdSegmentBox(vec2 p, vec2 a, vec2 b, float halfW) {
  vec2 ab = b - a;
  float len = max(1.0, length(ab));
  vec2 u = ab / len;
  vec2 r = p - a;
  float along = dot(r, u);
  float perp = abs(-r.x * u.y + r.y * u.x);
  float dx = max(0.0, max(-along, along - len));
  float dy = perp - halfW;
  return dx > 0.0 ? length(vec2(dx, max(0.0, dy))) : dy;
}

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

void main() {
  // Screen pixel -> world coordinate (top-down Y)
  vec2 screenPx = vec2(v_screen.x, 1.0 - v_screen.y) * u_viewSize;
  vec2 world = u_camPos - u_viewSize * 0.5 + screenPx;
  vec2 bgUv = world / max(u_tileSize, vec2(1.0));
  vec3 ground = texture(u_bgTex, bgUv).rgb;

  // Readability veil matching LisekVFX.drawMeadow
  if (u_biome == 0) {
    ground = mix(ground, vec3(0.055, 0.118, 0.071), 0.09);
  } else if (u_biome == 1) {
    ground = mix(ground, vec3(0.110, 0.071, 0.039), 0.17);
  } else if (u_biome == 3) {
    ground = mix(ground, vec3(0.086, 0.165, 0.290), 0.18);
  }

  // ---- MEDIUM & ULTRA: Animated Dappled Sunlight Canopy, Cloud Shadows & Biome Micro-Luster ----
  if (u_quality >= 1) {
    float sunVis = clamp(1.0 - smoothstep(0.56, 0.85, u_dayProgress), 0.14, 1.0);
    if (u_biome == 0 || u_biome == 1) {
      // Drifting Studio Ghibli cloud shadows & warm sunlit glades!
      vec2 wp = world - vec2(u_time * 18.0, u_time * 7.5);
      float c1 = sin(wp.x * 0.0029 + wp.y * 0.0017) * cos(wp.x * 0.0018 - wp.y * 0.0031 + 1.2);
      float c2 = sin(wp.x * 0.0052 - wp.y * 0.0044 + 2.4) * 0.45;
      float cloudF = c1 + c2;
      float shadowAmt = smoothstep(-0.12, -0.88, cloudF) * sunVis;
      float sunPool = smoothstep(0.28, 1.05, cloudF) * sunVis;
      vec3 shCol = (u_biome == 1) ? vec3(0.11, 0.055, 0.035) : vec3(0.045, 0.125, 0.095);
      vec3 hiCol = (u_biome == 1) ? vec3(1.0, 0.78, 0.38) : vec3(1.0, 0.96, 0.68);
      ground = mix(ground, ground * (0.82 + shCol * 0.6), shadowAmt * 0.56);
      ground += hiCol * sunPool * (u_quality >= 2 ? 0.115 : 0.075);

      if (u_quality >= 2) {
        // Ultra: fine breathing leaf-gap sun-dapples dancing gently across the meadow/forest floor!
        vec2 dp = world - vec2(u_time * 11.0, u_time * 5.0);
        float dapple = sin(dp.x * 0.017 + sin(dp.y * 0.014 + u_time * 0.7)) * cos(dp.y * 0.019 - u_time * 0.45);
        float dapMask = smoothstep(0.62, 0.96, dapple) * (1.0 - shadowAmt * 0.75) * sunVis;
        ground += hiCol * dapMask * 0.068;
      }
    } else if (u_biome == 3) {
      // Frost: drifting snowcloud shade + sparkling diamond snow-dust glints!
      vec2 wp = world - vec2(u_time * 14.0, u_time * 6.0);
      float cf = sin(wp.x * 0.0026 + wp.y * 0.0021) * cos(wp.x * 0.0019 - wp.y * 0.0028);
      ground = mix(ground, ground * vec3(0.84, 0.90, 1.02), smoothstep(-0.15, -0.85, cf) * 0.42);
      // Diamond snow micro-glints reacting subtly to camera parallax
      vec2 sc = floor(world / 34.0);
      vec2 sf = fract(world / 34.0) - 0.5;
      float sr = hash21(sc);
      if (sr > 0.78) {
        vec2 so = vec2(hash21(sc + 4.3) - 0.5, hash21(sc + 11.7) - 0.5) * 0.68;
        float dd = length(sf - so);
        float angPhase = dot(u_camPos, vec2(0.014, 0.011)) + u_time * 2.1 + sr * 40.0;
        float tw = pow(max(0.0, sin(angPhase)), 6.0);
        ground += vec3(0.75, 0.95, 1.0) * exp(-dd * dd * 110.0) * tw * (u_quality >= 2 ? 0.34 : 0.22);
      }
    } else if (u_biome == 2) {
      // Crystal: subtle wet-mineral floor sheen
      float sh = 0.5 + 0.5 * sin(world.x * 0.012 + world.y * 0.009 + u_time * 0.9);
      ground += vec3(0.04, 0.16, 0.19) * sh * (u_quality >= 2 ? 0.09 : 0.05);
    }
  }

  // ---- MEADOW: Live GPU Studio Ghibli Winding River + Directional Sunlit Water Refraction ----
  if (u_biome == 0) {
    float sd; vec2 nrm;
    meadowField(world, sd, nrm);
    float halfW = 59.0 + 5.5 * sin(world.x * 0.0019 + world.y * 0.0015 + 0.4);
    float wob = 4.2 * (sin(world.x * 0.039 + world.y * 0.027) * 0.6 + cos(world.x * 0.068 - world.y * 0.059) * 0.4);
    float dist = abs(sd) + wob;

    if (dist < halfW + 24.0) {
      vec3 col = ground;
      // Bank normal pointing outward from water into this side's bank; sunlight comes from top-left!
      vec2 bankNrm = nrm * (sd >= 0.0 ? 1.0 : -1.0);
      vec2 sunDir = vec2(-0.552, -0.834);
      float shadeSide = smoothstep(-0.42, 0.62, dot(bankNrm, sunDir));

      // Soft painterly damp mossy grass & warm sunlit river-earth embankment (no harsh black border!)
      float bankOuter = 1.0 - smoothstep(halfW + 6.0, halfW + 23.0, dist);
      col = mix(col, vec3(0.13, 0.25, 0.13), bankOuter * (0.28 + 0.14 * shadeSide));
      float bankMid = 1.0 - smoothstep(halfW + 1.0, halfW + 12.0, dist);
      col = mix(col, mix(vec3(0.29, 0.38, 0.23), vec3(0.18, 0.29, 0.17), shadeSide), bankMid * 0.56);
      float bankShore = 1.0 - smoothstep(halfW - 1.5, halfW + 5.5, dist);
      col = mix(col, mix(vec3(0.42, 0.44, 0.30), vec3(0.24, 0.32, 0.22), shadeSide), bankShore * 0.52);

      if (dist < halfW + 2.5) {
        // Consistent stream tangent along entire river (never flips sign!)
        vec2 tanDir = vec2(-nrm.y, nrm.x);

        // Live GPU water refraction ripple distortion
        float w1 = sin(world.x * 0.055 + world.y * 0.042 + u_time * 2.3);
        float w2 = cos(world.x * 0.048 - world.y * 0.063 - u_time * 1.8);
        vec2 refractOff = vec2(w1, w2) * 3.4;

        // Layer 1: Submerged painted mossy riverbed pebbles with gentle refraction
        vec2 bedUv = (world + refractOff) / 272.0;
        vec3 bedCol = texture(u_subTex, bedUv).rgb;

        // Layer 2: Bounded dual-phase current flow along stream tangent (zero curve-stretching even after 30 min!)
        float phA = fract(u_time * 0.22);
        float phB = fract(phA + 0.5);
        float blendAB = abs(phA * 2.0 - 1.0);
        vec2 swSway = nrm * sin(u_time * 1.25 + world.x * 0.018 + world.y * 0.015) * 3.8;
        vec3 flowA = texture(u_subTex, (world - tanDir * (phA * 44.0) + swSway) / 256.0).rgb;
        vec3 flowB = texture(u_subTex, (world - tanDir * (phB * 44.0) + swSway) / 256.0).rgb;
        vec3 flowCol = mix(flowA, flowB, blendAB);
        vec3 waterCol = mix(bedCol, flowCol, 0.28);

        // Rich Studio Ghibli emerald-turquoise deep center channel
        float centerDepth = 1.0 - smoothstep(0.0, 44.0, dist);
        waterCol = mix(waterCol, vec3(0.11, 0.58, 0.64), centerDepth * 0.26);

        // Animated sparkling watercolor surface caustics (translation-invariant everywhere in the world!)
        vec2 cw = world * 0.042;
        float caust1 = sin(cw.x + cw.y * 0.65 - u_time * 1.85 + sin(cw.y * 1.25 - cw.x * 0.72 + u_time * 1.0) * 1.35);
        float caust2 = cos(cw.x * 0.82 - cw.y * 1.12 + u_time * 1.35 + sin(sd * 0.082) * 1.1);
        float glint = smoothstep(0.68, 0.98, caust1 * caust2) * (1.0 - smoothstep(30.0, 55.0, dist));
        waterCol += vec3(0.76, 0.96, 0.94) * glint * (u_quality >= 2 ? 0.19 : 0.16);

        // Ultra: subtle sunlit / moonlit pinpoint glints dancing gently on the water (never harsh stripes!)
        if (u_quality >= 2) {
          vec2 sw = world * 0.072;
          float sp1 = sin(sw.x * 1.05 + sw.y * 0.78 - u_time * 2.5 + sin(sw.y * 1.35 - sw.x * 0.85 + u_time * 1.15) * 1.45);
          float sp2 = cos(sw.x * 0.88 - sw.y * 1.18 + u_time * 1.95 + sin(sd * 0.095) * 1.2);
          float spark = pow(max(0.0, sp1 * sp2), 7.0) * (1.0 - smoothstep(24.0, 50.0, dist));
          vec3 spCol = mix(vec3(1.0, 0.96, 0.82), vec3(0.76, 0.90, 1.0), smoothstep(0.62, 0.88, u_dayProgress));
          waterCol += spCol * spark * 0.24;
        }

        // Medium & Ultra: Soft rippling watercolor reflections from lanterns, fireflies & spells (soft-knee capped!)
        if (u_quality >= 1 && u_wLightCount > 0) {
          float ripBand = 0.64 + 0.36 * sin(sd * 0.15 + sin(world.x * 0.052 + world.y * 0.044 - u_time * 2.4) * 1.45);
          vec2 refP = world + refractOff * 2.6;
          vec3 refAccum = vec3(0.0);
          float refScale = (u_quality >= 2 ? 0.24 : 0.17);
          for (int i = 0; i < 12; i++) {
            if (i >= u_wLightCount) break;
            vec4 lp = u_wLightPos[i];
            float ld = length(refP - lp.xy);
            float lr = lp.z * 1.20;
            if (ld < lr) {
              float fall = pow(1.0 - ld / lr, 1.90);
              refAccum += u_wLightCol[i] * fall * lp.w * ripBand * refScale;
            }
          }
          // Soft knee & highlight protection prevent bright white glare patches or bloom blowout!
          refAccum = refAccum / (vec3(1.0) + refAccum * 1.65);
          waterCol += refAccum * (vec3(1.0) - waterCol * 0.52);
        }

        // Directional top-left overhanging grassy bank shadow + warm translucent sunlit opposite shallows!
        float inFromBank = max(0.0, halfW - dist);
        float shDeep = 1.0 - smoothstep(0.0, 14.0, inFromBank);
        float shSoft = 1.0 - smoothstep(0.0, 28.0, inFromBank);
        float shadowStrength = shDeep * (0.14 + 0.44 * shadeSide) + shSoft * (0.05 + 0.16 * shadeSide);
        waterCol = mix(waterCol, vec3(0.045, 0.165, 0.165), shadowStrength);

        // Warm golden-olive shallow translucency along sunlit (bottom-right) bank
        float shallowSun = (1.0 - shadeSide) * (1.0 - smoothstep(0.0, 14.0, inFromBank));
        waterCol = mix(waterCol, vec3(0.38, 0.56, 0.44), shallowSun * 0.34);

        // Delicate moving frothy shoreline hairline (translation-invariant!)
        float foamWave = sin(world.x * 0.062 + world.y * 0.054 - u_time * 2.4 + sd * 0.05) * 1.1;
        float foam = exp(-pow((inFromBank - 2.8 + foamWave) * 0.68, 2.0));
        waterCol = mix(waterCol, vec3(0.86, 0.98, 0.96), foam * (0.22 + 0.16 * (1.0 - shadeSide)));

        float waterMask = 1.0 - smoothstep(halfW - 2.6, halfW + 1.8, dist);
        col = mix(col, waterCol, waterMask);
      }
      outColor = vec4(col, 1.0);
      return;
    }
    outColor = vec4(ground, 1.0);
    return;
  }

  // ---- FROST: Live GPU Organic Glacial Crevasses + Multi-Ribbon Aurora Borealis ----
  if (u_biome == 3) {
    float sd; vec2 nrm;
    frostField(world, sd, nrm);
    float halfW = 60.0 + 5.5 * sin(world.x * 0.0019 + world.y * 0.0015 + 2.1);
    float wob = 5.5 * (abs(sin(world.x * 0.036 + world.y * 0.029)) * 1.1 - 0.55 + cos(world.x * 0.088 - world.y * 0.072) * 0.35);
    float dist = abs(sd) + wob;

    if (dist < halfW + 24.0) {
      vec3 col = ground;
      vec2 bankNrm = nrm * (sd >= 0.0 ? 1.0 : -1.0);
      float shadeSide = smoothstep(-0.42, 0.62, dot(bankNrm, vec2(-0.552, -0.834)));

      float rimOuter = 1.0 - smoothstep(halfW + 6.0, halfW + 23.0, dist);
      col = mix(col, vec3(0.32, 0.48, 0.66), rimOuter * 0.38);
      float rimSnow = 1.0 - smoothstep(halfW + 1.0, halfW + 12.0, dist);
      col = mix(col, vec3(0.80, 0.93, 1.00), rimSnow * (0.64 + 0.22 * (1.0 - shadeSide)));
      float rimIce = 1.0 - smoothstep(halfW - 1.5, halfW + 5.0, dist);
      col = mix(col, vec3(0.16, 0.36, 0.56), rimIce * 0.78);

      if (dist < halfW + 2.5) {
        vec3 abyssCol = texture(u_subTex, world / 300.0).rgb;
        // Drifting aurora shimmer deep inside crevasse (Ultra: silk emerald-cyan-violet curtains!)
        float aur = 0.5 + 0.5 * sin(world.x * 0.012 + world.y * 0.015 + u_time * 1.4);
        float centerA = 1.0 - smoothstep(0.0, 42.0, dist);
        if (u_quality >= 2) {
          float ribbon1 = pow(0.5 + 0.5 * sin(world.x * 0.018 - world.y * 0.011 + u_time * 1.7 + sin(world.y * 0.024) * 1.5), 2.5);
          float ribbon2 = pow(0.5 + 0.5 * cos(world.x * 0.014 + world.y * 0.021 - u_time * 1.3), 3.0);
          vec3 aurCol = mix(vec3(0.16, 0.94, 0.78), vec3(0.62, 0.44, 1.0), ribbon2);
          abyssCol += aurCol * centerA * (0.14 + 0.26 * ribbon1);
        } else {
          abyssCol += vec3(0.18, 0.86, 0.82) * centerA * (0.11 + 0.09 * aur);
        }
        // Directional glacial cliff overhang shadow
        float inFromEdge = max(0.0, halfW - dist);
        float shDeep = 1.0 - smoothstep(0.0, 15.0, inFromEdge);
        float shSoft = 1.0 - smoothstep(0.0, 30.0, inFromEdge);
        abyssCol = mix(abyssCol, vec3(0.018, 0.048, 0.115), shDeep * (0.34 + 0.40 * shadeSide) + shSoft * (0.10 + 0.18 * shadeSide));

        float mask = 1.0 - smoothstep(halfW - 2.2, halfW + 1.5, dist);
        col = mix(col, abyssCol, mask);
      }
      // Medium & Ultra: delicate icy mist curling off crevasse rim
      if (u_quality >= 1) {
        float mistBand = exp(-pow((dist - halfW) * 0.09, 2.0));
        float mistW = 0.5 + 0.5 * sin(world.x * 0.024 + world.y * 0.019 - u_time * 1.1);
        col += vec3(0.56, 0.88, 1.0) * mistBand * mistW * (u_quality >= 2 ? 0.18 : 0.10);
      }
      outColor = vec4(col, 1.0);
      return;
    }
    outColor = vec4(ground, 1.0);
    return;
  }

  // ---- CRYSTAL: Varied Octagonal Caverns + Merged Mega-Halls + Luminous Chasm Mist ----
  if (u_biome == 2) {
    float minD = 1e6;
    for (int i = 0; i < 24; i++) {
      if (i >= u_cellCount) break;
      vec4 c = u_cells[i];
      vec2 lp = abs(world - c.xy);
      float dBox = max(lp.x - c.z, lp.y - c.z);
      float dDiag = (lp.x + lp.y - c.w) * 0.70710678;
      float dOct = max(dBox, dDiag);
      minD = min(minD, dOct);
    }
    for (int i = 0; i < 24; i++) {
      if (i >= u_mergeCount) break;
      vec4 m = u_merges[i];
      minD = min(minD, sdSegmentBox(world, m.xy, m.zw, 118.0));
    }

    if (minD <= 6.0) {
      // Walkable crystal cavern floor + sculpted cyan-slate cornice near cliff edge
      vec3 col = ground;
      // Ultra: subtle wet-crystal spell light reflection across the cavern floor!
      if (u_quality >= 2 && u_wLightCount > 0) {
        for (int i = 0; i < 8; i++) {
          if (i >= u_wLightCount) break;
          vec4 lp = u_wLightPos[i];
          float ld = length(world - lp.xy);
          if (ld < lp.z * 1.2) {
            float fl = pow(1.0 - ld / (lp.z * 1.2), 2.0);
            col += u_wLightCol[i] * fl * lp.w * 0.16;
          }
        }
      }
      float rimDark = smoothstep(-10.0, 0.0, minD);
      col = mix(col, vec3(0.04, 0.08, 0.13), rimDark * 0.85);
      float rimSlate = exp(-pow((minD + 3.2) * 0.36, 2.0));
      col = mix(col, vec3(0.22, 0.36, 0.42), rimSlate * 0.80);
      float rimGlow = exp(-pow((minD + 5.8) * 0.55, 2.0));
      col += vec3(0.32, 0.88, 0.98) * rimGlow * (u_quality >= 2 ? 0.46 : 0.32);
      if (minD > 0.0) {
        vec3 chasmBase = vec3(0.035, 0.040, 0.130);
        col = mix(col, chasmBase, smoothstep(0.0, 4.0, minD));
      }
      outColor = vec4(col, 1.0);
      return;
    } else {
      // Deep glowing underground chasm with cliff shadow, curling mist & drifting crystal spores
      float depth = clamp(minD / 240.0, 0.0, 1.0);
      vec3 chasm = mix(vec3(0.095, 0.118, 0.280), vec3(0.030, 0.032, 0.115), depth);
      float cliffSh = 1.0 - smoothstep(0.0, 34.0, minD);
      chasm = mix(chasm, vec3(0.008, 0.010, 0.045), cliffSh * 0.72);
      if (u_quality >= 1) {
        float mWave = 0.5 + 0.5 * sin(world.x * 0.014 - u_time * 0.8 + sin(world.y * 0.016 + u_time * 0.5));
        float mEdge = (1.0 - smoothstep(4.0, 88.0, minD)) * smoothstep(2.0, 18.0, minD);
        vec3 mCol = mix(vec3(0.20, 0.86, 0.95), vec3(0.58, 0.38, 0.98), mWave);
        chasm += mCol * mEdge * (u_quality >= 2 ? 0.24 : 0.13);
      }
      vec2 sp = (world - u_camPos * 0.35) / 145.0;
      vec2 cellId = floor(sp);
      vec2 f = fract(sp) - 0.5;
      float rnd = hash21(cellId);
      if (rnd > 0.62) {
        vec2 offs = vec2(hash21(cellId + 7.1) - 0.5, hash21(cellId + 19.3) - 0.5) * 0.55;
        float dd = length(f - offs);
        float tw = 0.45 + 0.55 * sin(u_time * 2.2 + rnd * 25.0);
        vec3 gemCol = rnd > 0.82 ? vec3(0.68, 0.52, 1.0) : vec3(0.42, 0.92, 1.0);
        chasm += gemCol * exp(-dd * dd * 38.0) * tw * (u_quality >= 2 ? 0.72 : 0.55) * smoothstep(10.0, 40.0, minD);
      }
      outColor = vec4(chasm, 1.0);
      return;
    }
  }

  // ---- SKY CITADEL: 2-Pass Rendering (Pass 1 = Twilight Void+Nebula+Stars, Pass 2 = Floating Marble Islands) ----
  if (u_biome == 4) {
    float minD = 1e6;
    float minShadowD = 1e6;
    for (int i = 0; i < 24; i++) {
      if (i >= u_cellCount) break;
      vec4 c = u_cells[i];
      minD = min(minD, length(world - c.xy) - c.z);
      minShadowD = min(minShadowD, length((world - vec2(20.0, 38.0)) - c.xy) - (c.z + 20.0));
    }

    if (u_pass == 1) {
      float glow = 1.0 - smoothstep(0.0, 260.0, max(0.0, minD));
      vec3 sky = mix(vec3(0.255, 0.224, 0.498), vec3(0.515, 0.435, 0.755), glow * 0.72);
      // Medium & Ultra: flowing celestial twilight nebula wisps!
      if (u_quality >= 1) {
        vec2 np = (world - u_camPos * 0.28) * 0.0022;
        float neb = sin(np.x * 2.1 + u_time * 0.14 + cos(np.y * 2.4 - u_time * 0.1)) * cos(np.y * 1.9 + sin(np.x * 1.7));
        vec3 nebCol = mix(vec3(0.62, 0.44, 0.92), vec3(0.96, 0.74, 0.48), 0.5 + 0.5 * sin(np.x + np.y));
        sky += nebCol * smoothstep(0.15, 0.95, neb) * (u_quality >= 2 ? 0.22 : 0.12);
      }
      float sh = 1.0 - smoothstep(-10.0, 38.0, minShadowD);
      sky = mix(sky, vec3(0.11, 0.07, 0.26), sh * 0.38);

      vec2 sp = (world - u_camPos * 0.45) / 110.0;
      vec2 cid = floor(sp);
      vec2 f = fract(sp) - 0.5;
      float r = hash21(cid);
      if (r > (u_quality >= 2 ? 0.46 : 0.56)) {
        vec2 offs = vec2(hash21(cid + 3.7) - 0.5, hash21(cid + 11.9) - 0.5) * 0.65;
        vec2 dp = f - offs;
        float tw = 0.45 + 0.55 * sin(u_time * 2.6 + r * 31.0);
        float core = exp(-dot(dp, dp) * 90.0);
        float crossS = exp(-abs(dp.x) * 32.0 - abs(dp.y) * 9.0) + exp(-abs(dp.y) * 32.0 - abs(dp.x) * 9.0);
        vec3 stCol = r > 0.80 ? vec3(1.0, 0.91, 0.62) : vec3(0.89, 0.93, 1.0);
        sky += stCol * (core * 0.85 + crossS * (u_quality >= 2 ? 0.48 : 0.35)) * tw;
      }
      outColor = vec4(sky, 1.0);
      return;
    }

    if (u_pass == 2) {
      if (minD > 9.5) discard;
      vec3 col = ground;
      if (u_quality >= 1) {
        float sheen = 0.5 + 0.5 * sin(world.x * 0.006 - world.y * 0.005 + u_time * 0.6);
        col += vec3(1.0, 0.92, 0.72) * sheen * (u_quality >= 2 ? 0.08 : 0.045);
      }
      float outerDrop = smoothstep(3.5, 9.5, minD);
      float rimMask = 1.0 - smoothstep(4.5, 8.8, minD);
      float marble = exp(-pow((minD - 0.0) * 0.26, 2.0));
      float goldOut = exp(-pow((minD - 4.4) * 0.72, 2.0));
      float goldIn = exp(-pow((minD + 4.4) * 0.72, 2.0));

      col = mix(col, vec3(0.10, 0.08, 0.20), smoothstep(-6.0, 5.5, minD) * 0.55);
      col = mix(col, vec3(0.90, 0.86, 0.78), marble * 0.94);
      col = mix(col, vec3(0.88, 0.70, 0.36), clamp(goldOut * 0.92 + goldIn * 0.82, 0.0, 1.0));
      if (u_quality >= 2) {
        float halo = exp(-pow((minD - 1.5) * 0.24, 2.0));
        col += vec3(1.0, 0.88, 0.52) * halo * (0.16 + 0.08 * sin(u_time * 2.4 + world.x * 0.01));
      }
      float alpha = mix(1.0, rimMask * 0.65, outerDrop);
      outColor = vec4(col * alpha, alpha);
      return;
    }
  }

  // Autumn & fallback
  outColor = vec4(ground, 1.0);
}`;

  const SPRITE_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec2 a_pos;
layout(location = 1) in vec2 a_uv;
layout(location = 2) in vec4 a_color;
layout(location = 3) in vec3 a_fx; // x=texSlot, y=fxParam(flash / innerR / elemental / speed), z=mode

uniform vec2 u_invHalfSize; // (2/W, 2/H)
uniform vec2 u_offset;      // world-to-screen offset in pixels

out vec2 v_uv;
out vec4 v_color;
out vec3 v_fx;

void main() {
  vec2 sp = a_pos + u_offset;
  vec2 ndc = vec2(sp.x * u_invHalfSize.x - 1.0, 1.0 - sp.y * u_invHalfSize.y);
  gl_Position = vec4(ndc, 0.0, 1.0);
  v_uv = a_uv;
  v_color = a_color;
  v_fx = a_fx;
}`;

  const SPRITE_FS = `#version 300 es
precision highp float;

in vec2 v_uv;
in vec4 v_color;
in vec3 v_fx;
out vec4 outColor;

uniform sampler2D u_tex[16];
uniform float u_time;
uniform int u_quality;
uniform vec2 u_rimDir;   // screen-space unit vector pointing toward sun/moon
uniform vec4 u_rimColor; // rgb = rim color, a = rim intensity

vec4 sampleSlot(int s, vec2 uv) {
  if (s < 8) {
    if (s < 4) {
      if (s < 2) return s == 0 ? texture(u_tex[0], uv) : texture(u_tex[1], uv);
      return s == 2 ? texture(u_tex[2], uv) : texture(u_tex[3], uv);
    } else {
      if (s < 6) return s == 4 ? texture(u_tex[4], uv) : texture(u_tex[5], uv);
      return s == 6 ? texture(u_tex[6], uv) : texture(u_tex[7], uv);
    }
  } else {
    if (s < 12) {
      if (s < 10) return s == 8 ? texture(u_tex[8], uv) : texture(u_tex[9], uv);
      return s == 10 ? texture(u_tex[10], uv) : texture(u_tex[11], uv);
    } else {
      if (s < 14) return s == 12 ? texture(u_tex[12], uv) : texture(u_tex[13], uv);
      return s == 14 ? texture(u_tex[14], uv) : texture(u_tex[15], uv);
    }
  }
}

void main() {
  int mode = int(v_fx.z + 0.5);

  if (mode == 2) {
    // Procedural anti-aliased circle / ring / soft disc (v_uv in [-1..1], v_fx.y = innerR)
    float r = length(v_uv);
    float innerR = v_fx.y;
    float a = 0.0;
    if (innerR < 0.0) {
      a = pow(clamp(1.0 - r, 0.0, 1.0), -innerR);
    } else if (innerR == 0.0) {
      float fw = max(0.018, fwidth(r) * 1.25);
      a = 1.0 - smoothstep(1.0 - fw, 1.0, r);
    } else {
      float fw = max(0.015, fwidth(r) * 1.25);
      a = smoothstep(innerR - fw, innerR + fw, r) * (1.0 - smoothstep(1.0 - fw, 1.0, r));
    }
    float finalA = a * v_color.a;
    if (finalA <= 0.002) discard;
    outColor = vec4(v_color.rgb * finalA, finalA);
    return;
  }

  if (mode == 3) {
    // Smooth radial vignette (Zone tint)
    float r = length(v_uv);
    float f = smoothstep(0.22, 1.0, r);
    float finalA = mix(0.35, 1.60, f) * v_color.a;
    outColor = vec4(v_color.rgb * finalA, finalA);
    return;
  }

  if (mode == 5) {
    // Living Swirling Fire Pool Shader (v_uv in [-1..1], v_fx.y = seed)
    float r = length(v_uv);
    if (r > 1.0) discard;
    float ang = atan(v_uv.y, v_uv.x);
    float seed = v_fx.y;
    float swirl = sin(ang * 5.0 - u_time * 4.2 + r * 5.0 + seed) * 0.5
                + cos(ang * 8.0 + u_time * 5.6 - r * 7.5 - seed) * 0.35
                + sin(r * 11.0 - u_time * 6.4) * 0.25;
    float edgeR = 0.86 + swirl * 0.13;
    float mask = 1.0 - smoothstep(edgeR - 0.18, edgeR, r);
    float ring = exp(-pow((r - (edgeR - 0.09)) * 7.5, 2.0)) * (0.65 + 0.35 * sin(ang * 6.0 + u_time * 7.0));
    float core = pow(clamp(1.0 - r * 1.12, 0.0, 1.0), 1.6);
    vec3 col = mix(v_color.rgb, vec3(1.0, 0.92, 0.52), clamp(core * 0.85 + ring * 0.72, 0.0, 1.0));
    float finalA = clamp(mask * 0.62 + ring * 0.72, 0.0, 1.0) * v_color.a;
    if (finalA <= 0.003) discard;
    outColor = vec4(col * finalA, finalA);
    return;
  }

  if (mode == 6) {
    // Arcane Rotating Runic Circle Shader (Shrines & Ultimates; v_uv in [-1..1], v_fx.y = progress 0..1)
    float r = length(v_uv);
    if (r > 1.0) discard;
    float ang = atan(v_uv.y, v_uv.x);
    float prog = clamp(v_fx.y, 0.0, 1.0);
    float outerRing = exp(-pow((r - 0.94) * 30.0, 2.0));
    float innerRing = exp(-pow((r - 0.77) * 28.0, 2.0));
    // Ticking rotating arcane rune dashes between r=0.79 and r=0.92
    float runeBand = smoothstep(0.78, 0.81, r) * (1.0 - smoothstep(0.90, 0.93, r));
    float runes = smoothstep(0.15, 0.55, sin(ang * 16.0 + u_time * 1.8)) * smoothstep(-0.3, 0.4, cos(ang * 8.0 - u_time * 1.1));
    // Counter-rotating inner star filaments
    float starR = 0.45 + 0.14 * cos(ang * 6.0 - u_time * 2.2);
    float star = exp(-pow((r - starR) * 22.0, 2.0)) * 0.55;
    // Harmonic pulse & progress fill
    float fill = (1.0 - smoothstep(0.0, 0.25 + 0.72 * prog, r)) * 0.26;
    float pulse = exp(-pow((r - fract(u_time * 0.55)) * 12.0, 2.0)) * 0.30;
    float a = clamp(outerRing * 0.95 + innerRing * 0.62 + runeBand * runes * 0.78 + star + fill + pulse, 0.0, 1.0);
    vec3 col = mix(v_color.rgb, vec3(1.0, 0.98, 0.86), clamp(outerRing * 0.55 + runes * runeBand * 0.45, 0.0, 1.0));
    float finalA = a * v_color.a;
    if (finalA <= 0.003) discard;
    outColor = vec4(col * finalA, finalA);
    return;
  }

  if (mode == 7) {
    // True 7-Color Optical Rainbow Prism Dispersion Shader (v_uv.x along beam [0..1], v_uv.y across [-1..1])
    float fanScale = mix(0.62, 1.0, clamp(v_uv.x, 0.0, 1.0));
    float fy = v_uv.y / fanScale;
    float ay = abs(fy);
    if (ay > 1.0) discard;
    float u = clamp(fy * 0.5 + 0.5, 0.0, 0.9999);
    float bandF = u * 7.0;
    int idx = int(floor(bandF));
    float frac = fract(bandF);
    // 7 vivid saturated optical rainbow colors (Red -> Orange -> Yellow -> Green -> Cyan -> Blue -> Violet)
    vec3 c0 = vec3(0.98, 0.14, 0.22); // Red
    vec3 c1 = vec3(1.00, 0.50, 0.08); // Orange
    vec3 c2 = vec3(0.98, 0.88, 0.12); // Yellow
    vec3 c3 = vec3(0.14, 0.86, 0.34); // Green
    vec3 c4 = vec3(0.06, 0.78, 0.98); // Cyan
    vec3 c5 = vec3(0.20, 0.40, 1.00); // Blue
    vec3 c6 = vec3(0.66, 0.22, 0.98); // Violet
    vec3 col = c0;
    vec3 nextCol = c1;
    if (idx == 0) { col = c0; nextCol = c1; }
    else if (idx == 1) { col = c1; nextCol = c2; }
    else if (idx == 2) { col = c2; nextCol = c3; }
    else if (idx == 3) { col = c3; nextCol = c4; }
    else if (idx == 4) { col = c4; nextCol = c5; }
    else if (idx == 5) { col = c5; nextCol = c6; }
    else { col = c6; nextCol = c6; }
    // Crisp distinct stripes with soft anti-aliased blend only at the very edge between bands
    float blendEdge = smoothstep(0.76, 1.0, frac);
    col = mix(col, nextCol, blendEdge * 0.75);
    // Traveling spectral sparkle wave along the beam (keeps rich chroma, zero white washout!)
    float wave = 0.90 + 0.10 * sin(v_uv.x * 24.0 - u_time * 16.0 + u * 6.283);
    float glint = pow(max(0.0, sin(v_uv.x * 42.0 - u_time * 22.0 + float(idx) * 1.9)), 10.0) * 0.20;
    col = clamp(col * wave + vec3(glint), 0.0, 1.0);
    // Subtle dark outer edge framing + gentle tip fade so all 7 stripes pop over bright grass or snow
    float edgeMask = 1.0 - smoothstep(0.86, 1.0, ay);
    float darkRim = smoothstep(0.80, 0.94, ay) * (1.0 - smoothstep(0.95, 1.0, ay));
    col = mix(col, col * 0.42, darkRim * 0.65);
    float tipFade = smoothstep(0.0, 0.03, v_uv.x) * (1.0 - smoothstep(0.94, 1.0, v_uv.x));
    float finalA = clamp(edgeMask * 0.94 + darkRim * 0.48, 0.0, 1.0) * tipFade * v_color.a;
    if (finalA <= 0.003) discard;
    outColor = vec4(col * finalA, finalA);
    return;
  }

  if (mode == 8) {
    // Soft Feathered Electric / Comet Energy Beam (v_uv.y across [-1..1], zero boxy edges!)
    float ay = abs(v_uv.y);
    if (ay > 1.0) discard;
    float core = exp(-ay * ay * 22.0);
    float aura = pow(clamp(1.0 - ay, 0.0, 1.0), 2.1);
    vec3 col = mix(v_color.rgb, vec3(1.0), core * 0.92);
    float finalA = clamp(aura * 0.68 + core * 0.98, 0.0, 1.0) * v_color.a;
    if (finalA <= 0.003) discard;
    outColor = vec4(col * finalA, finalA);
    return;
  }

  // mode == 0 (unlit stamp/UI), mode == 1 (world sun-rim lit sprite), mode == 4 (elemental frozen/burning sprite), mode == 9 (spirit/fur tinted sprite)
  int slot = int(v_fx.x + 0.5);
  vec4 tex = sampleSlot(slot, v_uv);
  if (tex.a <= 0.003) discard;

  vec3 rgb;
  if (mode == 9) {
    // Ethereal Spirit Kitsune / Fur-Tint mode: preserves dark ink & luminous tip while tinting midtones cleanly!
    vec3 base = tex.rgb / max(tex.a, 0.004);
    float lum = dot(base, vec3(0.299, 0.587, 0.114));
    float midMask = smoothstep(0.14, 0.38, lum) * (1.0 - smoothstep(0.80, 0.97, lum));
    vec3 spiritCol = mix(v_color.rgb, vec3(1.0), 0.14);
    vec3 tinted = mix(base * 0.86, vec3(lum * 1.18) * spiritCol, 0.78 * midMask);
    vec3 spiritRim = mix(v_color.rgb, vec3(1.0), 0.52) * (0.10 + 0.12 * smoothstep(0.50, 0.94, lum));
    rgb = clamp(tinted + spiritRim * 0.50, 0.0, 1.0) * tex.a;
  } else {
    rgb = tex.rgb * v_color.rgb;
  }

  // Medium & Ultra: 1-tap painterly Studio Ghibli directional sun/moon rim lighting on world sprites!
  if ((mode == 1 || mode == 4) && u_quality >= 1 && u_rimColor.a > 0.01) {
    float stepPx = (u_quality >= 2) ? 2.35 : 1.75;
    // gl_FragCoord.y increases upward whereas u_rimDir.y is negative-up (canvas coords), so negate u_rimDir.y
    vec2 uvOff = dFdx(v_uv) * (u_rimDir.x * stepPx) + dFdy(v_uv) * (-u_rimDir.y * stepPx);
    if (length(uvOff) < 0.075) {
      float nearA = sampleSlot(slot, clamp(v_uv + uvOff, 0.0, 1.0)).a;
      float rimEdge = clamp((tex.a - nearA) * 1.45, 0.0, 1.0);
      rgb += u_rimColor.rgb * (rimEdge * u_rimColor.a * tex.a);
    }
  }

  if (mode == 4 && u_quality >= 1) {
    // Elemental enemy status: fxParam > 0 => Crystalline Frost, fxParam < 0 => Molten Burning Ember!
    float elem = v_fx.y;
    if (elem > 0.1) {
      float frostGlint = pow(max(0.0, sin(v_uv.x * 38.0 + u_time * 3.5) * cos(v_uv.y * 38.0 - u_time * 2.8)), 4.0);
      vec2 eOff = dFdx(v_uv) * 2.2 + dFdy(v_uv) * 2.2;
      float iceRim = length(eOff) < 0.075 ? clamp(tex.a - sampleSlot(slot, clamp(v_uv + eOff, 0.0, 1.0)).a, 0.0, 1.0) : 0.0;
      rgb = mix(rgb, vec3(0.62, 0.94, 1.0) * tex.a, 0.24) + vec3(0.82, 0.98, 1.0) * (frostGlint * 0.42 + iceRim * 0.55) * tex.a;
    } else if (elem < -0.1) {
      float flame = 0.5 + 0.5 * sin(v_uv.x * 26.0 + sin(v_uv.y * 22.0 + u_time * 9.5) * 2.0);
      float ember = pow(flame, 3.0) * smoothstep(0.15, 0.95, v_uv.y);
      vec2 fOff = dFdy(v_uv) * 2.6;
      float fireRim = length(fOff) < 0.075 ? clamp(tex.a - sampleSlot(slot, clamp(v_uv + fOff, 0.0, 1.0)).a, 0.0, 1.0) : 0.0;
      rgb += vec3(1.0, 0.48, 0.14) * (ember * 0.36 + fireRim * 0.65) * tex.a;
    }
  } else {
    float flash = v_fx.y;
    if (flash > 0.01) {
      vec3 flashTint = vec3(1.0, 0.985, 0.91) * tex.a;
      rgb = mix(rgb, flashTint * (1.0 + flash * 0.45), clamp(flash * 0.88, 0.0, 1.0));
    }
  }

  float outA = tex.a * v_color.a;
  outColor = vec4(rgb * v_color.a, outA);
}`;

  // ---- ULTRA POST-PROCESSING SHADERS (Separable Gaussian Threshold Bloom + Shockwave Refraction + Ghibli Grading) ----
  const POST_BLOOM_FS = `#version 300 es
precision highp float;

in vec2 v_screen;
out vec4 outColor;

uniform sampler2D u_tex;
uniform sampler2D u_auxTex;
uniform vec2 u_texel;
uniform int u_pass; // 0 = luma extract + horizontal blur, 1 = vertical blur

vec3 extractBright(vec2 uv) {
  vec3 c = texture(u_tex, uv).rgb;
  float luma = dot(c, vec3(0.299, 0.587, 0.114));
  float maxC = max(c.r, max(c.g, c.b));
  float sat = maxC - min(c.r, min(c.g, c.b));
  // Favor true light sources, firepools, lanterns & magic orbs without blowing out heroes, turrets or marble bridges!
  float w = smoothstep(0.84, 1.12, maxC + sat * 0.14) * smoothstep(0.60, 0.96, luma + sat * 0.24);
  vec3 bLight = texture(u_auxTex, uv).rgb * 0.56;
  return c * (w * 0.72) + bLight;
}

void main() {
  if (u_pass == 0) {
    vec3 acc = extractBright(v_screen) * 0.227027;
    acc += (extractBright(v_screen + vec2(u_texel.x * 1.5, 0.0)) + extractBright(v_screen - vec2(u_texel.x * 1.5, 0.0))) * 0.1945946;
    acc += (extractBright(v_screen + vec2(u_texel.x * 3.2, 0.0)) + extractBright(v_screen - vec2(u_texel.x * 3.2, 0.0))) * 0.1216216;
    acc += (extractBright(v_screen + vec2(u_texel.x * 5.2, 0.0)) + extractBright(v_screen - vec2(u_texel.x * 5.2, 0.0))) * 0.054054;
    outColor = vec4(acc, 1.0);
  } else {
    vec3 acc = texture(u_tex, v_screen).rgb * 0.227027;
    acc += (texture(u_tex, v_screen + vec2(0.0, u_texel.y * 1.5)).rgb + texture(u_tex, v_screen - vec2(0.0, u_texel.y * 1.5)).rgb) * 0.1945946;
    acc += (texture(u_tex, v_screen + vec2(0.0, u_texel.y * 3.2)).rgb + texture(u_tex, v_screen - vec2(0.0, u_texel.y * 3.2)).rgb) * 0.1216216;
    acc += (texture(u_tex, v_screen + vec2(0.0, u_texel.y * 5.2)).rgb + texture(u_tex, v_screen - vec2(0.0, u_texel.y * 5.2)).rgb) * 0.054054;
    outColor = vec4(acc, 1.0);
  }
}`;

  const POST_FINAL_FS = `#version 300 es
precision highp float;

in vec2 v_screen;
out vec4 outColor;

uniform sampler2D u_sceneTex;
uniform sampler2D u_bloomTex;
uniform float u_time;
uniform float u_aspect;
uniform float u_dayProgress;
uniform float u_bossActive;
uniform float u_frostFreeze; // 0..1 Frost Fox Time-Stop crystalline border
uniform float u_lowHp;       // 0..1 Low-HP heartbeat pulse
uniform float u_bloomScale;  // Single-composite velvety bloom intensity (dampened under Reduced FX)
uniform int u_waveCount;
uniform vec4 u_waves[6];     // screenUvX, screenUvY, radiusNormY, strength

void main() {
  vec2 uv = v_screen;
  vec2 disp = vec2(0.0);
  float caAmt = 0.0;

  // 1. Live Shockwave & Ultimate UV Refraction Distortion!
  for (int i = 0; i < 6; i++) {
    if (i >= u_waveCount) break;
    vec4 w = u_waves[i];
    vec2 diff = uv - w.xy;
    vec2 ad = vec2(diff.x * u_aspect, diff.y);
    float dist = length(ad);
    float ringW = max(0.032, w.z * 0.22);
    float delta = dist - w.z;
    float waveProfile = exp(-(delta * delta) / (ringW * ringW));
    if (waveProfile > 0.005 && dist > 0.001) {
      vec2 dir = ad / dist;
      float push = sin(clamp(delta / ringW, -1.5, 1.5) * 2.1) * waveProfile * w.w;
      disp += vec2(dir.x / u_aspect, dir.y) * push;
      caAmt += waveProfile * abs(w.w) * 0.55;
    }
  }

  vec2 sampleUv = clamp(uv + disp, 0.001, 0.999);
  vec3 col;
  if (caAmt > 0.0005) {
    // Crisp prismatic chromatic edge dispersion ONLY on shockwave crest!
    vec2 caOff = normalize(disp + vec2(0.0001)) * min(caAmt * 0.18, 0.0045);
    col.r = texture(u_sceneTex, clamp(sampleUv + caOff, 0.001, 0.999)).r;
    col.g = texture(u_sceneTex, sampleUv).g;
    col.b = texture(u_sceneTex, clamp(sampleUv - caOff, 0.001, 0.999)).b;
  } else {
    col = texture(u_sceneTex, sampleUv).rgb;
  }

  // 2. Soft Velvety Studio Ghibli Bloom Composite (single composite — highlight protection keeps sprites & bridges crisp!)
  vec3 bloom = texture(u_bloomTex, sampleUv).rgb;
  col += bloom * u_bloomScale * (1.0 - col * 0.62);

  // 3. Studio Ghibli Day-Cycle Split Toning & Gentle Filmic Highlight Roll-Off
  float golden = smoothstep(0.32, 0.54, u_dayProgress) * (1.0 - smoothstep(0.62, 0.80, u_dayProgress));
  float night = smoothstep(0.68, 0.92, u_dayProgress);
  float luma = dot(col, vec3(0.299, 0.587, 0.114));
  // Morning crispness + golden hour warm highlights/indigo shadows + velvet moonlight night
  vec3 shadowTone = mix(vec3(0.98, 1.00, 1.02), vec3(0.95, 0.93, 1.06), max(golden * 0.7, night));
  vec3 hiTone = mix(vec3(1.02, 1.01, 0.98), vec3(1.07, 0.99, 0.89), golden);
  hiTone = mix(hiTone, vec3(0.94, 0.99, 1.07), night * 0.65);
  col *= mix(shadowTone, hiTone, smoothstep(0.22, 0.82, luma));
  // Subtle vibrant saturation lift (Ghibli watercolor richness)
  float l2 = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(vec3(l2), col, 1.06 + u_bossActive * 0.04);
  // Soft filmic shoulder prevents stacked spells from clipping flat
  col = col / (1.0 + max(vec3(0.0), col - 0.86) * 0.42);

  // 4. Frost Fox Ultimate Time-Stop Crystalline Screen Border!
  vec2 centered = (uv - 0.5) * 2.0;
  float edgeDist = length(centered * vec2(0.88, 0.96));
  if (u_frostFreeze > 0.01) {
    float rim = smoothstep(0.55, 1.32, edgeDist);
    float ang = atan(centered.y, centered.x);
    float facet = 0.5 + 0.5 * sin(ang * 14.0 + u_time * 1.4) * cos(edgeDist * 18.0 - u_time * 2.0);
    float fMask = rim * u_frostFreeze;
    float gl = dot(col, vec3(0.299, 0.587, 0.114));
    col = mix(col, vec3(gl) * vec3(0.76, 0.92, 1.08), fMask * 0.52);
    col += vec3(0.68, 0.94, 1.0) * fMask * (0.28 + 0.28 * facet);
  }

  // 5. Gentle Low-HP Heartbeat Vignette + Soft Cinema Framing Vignette
  float vig = smoothstep(0.82, 1.52, edgeDist);
  col *= 1.0 - vig * (0.14 + u_bossActive * 0.05);
  if (u_lowHp > 0.01) {
    float hb = 0.55 + 0.45 * sin(u_time * 6.5);
    col = mix(col, vec3(0.55, 0.06, 0.10), smoothstep(0.62, 1.38, edgeDist) * u_lowHp * hb * 0.34);
  }

  outColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

  // ============================================================================
  // WEBGL2 HYBRID RENDERER CLASS
  // ============================================================================
  class LisekWebGLRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.gl = null;
      this.lost = false;
      this.viewW = 1280;
      this.viewH = 720;
      this.dpr = 1;
      this.maxTexUnits = 16;

      // Batch state (pre-allocated — ZERO per-frame allocations)
      this.vertData = new Float32Array(MAX_QUADS * VERTS_PER_QUAD * FLOATS_PER_VERT);
      this.quadCount = 0;
      this.boundTex = new Array(16).fill(null);
      this.boundTexCount = 0;
      this.blendMode = 'normal'; // 'normal' | 'additive' | 'multiply'
      this.offsetX = 0;
      this.offsetY = 0;
      this.targetW = 1280;
      this.targetH = 720;

      // Graphics quality mode: 'low' (0) | 'medium' (1) | 'ultra' (2)
      this.quality = 'ultra';
      this.qLevel = 2;

      // GPU resources
      this.terrainProg = null;
      this.spriteProg = null;
      this.postBloomProg = null;
      this.postFinalProg = null;
      this.fsVao = null;
      this.fsVbo = null;
      this.spriteVao = null;
      this.spriteVbo = null;
      this.spriteIbo = null;

      // Offscreen 1/3-scale Lighting & Bloom FBOs + Ultra Scene & Separable Post-Bloom FBOs
      this.lightW = 320;
      this.lightH = 180;
      this.lightFbo = null;
      this.lightTex = null;
      this.bloomFbo = null;
      this.bloomTex = null;

      this.sceneW = 0;
      this.sceneH = 0;
      this.sceneFbo = null;
      this.sceneTex = null;
      this.postBloomW = 0;
      this.postBloomH = 0;
      this.postBloomAFbo = null;
      this.postBloomATex = null;
      this.postBloomBFbo = null;
      this.postBloomBTex = null;
      this._worldFbo = null;

      // Per-frame lighting / sun-angle / rim-light state
      this._frameTime = 0;
      this._frameDayProgress = 0.15;
      this._rimDir = [-0.62, -0.78];
      this._rimColor = [1.0, 0.94, 0.72, 0.32];
      this._sunShadow = { dx: 12, dy: 5, stretch: 1.25, alpha: 0.22 };

      // Texture caches
      this.imgTexMap = new WeakMap();
      this.repeatTexMap = new WeakMap();
      this.stamps = Object.create(null);

      // Dynamic damage text texture atlas (512x512)
      this.textAtlasSize = 512;
      this.textAtlasTex = null;
      this.textScratch = null;
      this.textScratchCtx = null;
      this.textCache = new Map();
      this.textCursorX = 2;
      this.textCursorY = 2;
      this.textRowH = 0;

      // Uniform scratch buffers (reused every frame)
      this._cellsBuf = new Float32Array(24 * 4);
      this._mergesBuf = new Float32Array(24 * 4);
      this._wLightPosBuf = new Float32Array(12 * 4);
      this._wLightColBuf = new Float32Array(12 * 3);
      this._wavesBuf = new Float32Array(6 * 4);
      this._groundItems = [];
      this._deferredGlows = []; // Flat stride-5: x, y, r, colorStr, alpha (eliminates blend switches in Y-sort!)

      // Frame telemetry
      this.stats = { backend: 'webgl2', quality: this.quality, drawCalls: 0, quads: 0, texturesUploaded: 0 };

      this._onContextLost = (e) => {
        if (e && typeof e.preventDefault === 'function') e.preventDefault();
        this.lost = true;
      };
      this._onContextRestored = () => {
        this.lost = false;
        try {
          this._initGLResources();
          this.resize(this.viewW, this.viewH, this.dpr);
        } catch (_) {
          this.lost = true;
        }
      };

      const gl = canvas.getContext('webgl2', {
        alpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        premultipliedAlpha: true,
        preserveDrawingBuffer: false,
        powerPreference: 'high-performance'
      });
      if (!gl) throw new Error('WebGL2 unavailable');
      this.gl = gl;
      this.maxTexUnits = Math.min(16, Math.max(8, gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS) || 8));

      canvas.addEventListener('webglcontextlost', this._onContextLost, false);
      canvas.addEventListener('webglcontextrestored', this._onContextRestored, false);

      this._initGLResources();
    }

    _compileShader(type, src) {
      const gl = this.gl;
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        const log = gl.getShaderInfoLog(sh);
        gl.deleteShader(sh);
        throw new Error('Shader compile failed: ' + log);
      }
      return sh;
    }

    _linkProgram(vsSrc, fsSrc) {
      const gl = this.gl;
      const vs = this._compileShader(gl.VERTEX_SHADER, vsSrc);
      const fs = this._compileShader(gl.FRAGMENT_SHADER, fsSrc);
      const prog = gl.createProgram();
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        const log = gl.getProgramInfoLog(prog);
        gl.deleteProgram(prog);
        throw new Error('Program link failed: ' + log);
      }
      return prog;
    }

    _initGLResources() {
      const gl = this.gl;
      this.imgTexMap = new WeakMap();
      this.repeatTexMap = new WeakMap();
      this.stamps = Object.create(null);
      this.textCache.clear();
      this.textCursorX = 2;
      this.textCursorY = 2;
      this.textRowH = 0;

      // Reset FBO references cleanly on fresh init / context restore
      this.lightFbo = null; this.lightTex = null;
      this.bloomFbo = null; this.bloomTex = null;
      this.sceneFbo = null; this.sceneTex = null; this.sceneW = 0; this.sceneH = 0;
      this.postBloomAFbo = null; this.postBloomATex = null;
      this.postBloomBFbo = null; this.postBloomBTex = null;
      this.postBloomW = 0; this.postBloomH = 0;

      // 1. Programs & uniform locations
      this.terrainProg = this._linkProgram(TERRAIN_VS, TERRAIN_FS);
      this.tLoc = {
        bgTex: gl.getUniformLocation(this.terrainProg, 'u_bgTex'),
        subTex: gl.getUniformLocation(this.terrainProg, 'u_subTex'),
        camPos: gl.getUniformLocation(this.terrainProg, 'u_camPos'),
        viewSize: gl.getUniformLocation(this.terrainProg, 'u_viewSize'),
        tileSize: gl.getUniformLocation(this.terrainProg, 'u_tileSize'),
        time: gl.getUniformLocation(this.terrainProg, 'u_time'),
        biome: gl.getUniformLocation(this.terrainProg, 'u_biome'),
        pass: gl.getUniformLocation(this.terrainProg, 'u_pass'),
        cellCount: gl.getUniformLocation(this.terrainProg, 'u_cellCount'),
        cells: gl.getUniformLocation(this.terrainProg, 'u_cells[0]'),
        mergeCount: gl.getUniformLocation(this.terrainProg, 'u_mergeCount'),
        merges: gl.getUniformLocation(this.terrainProg, 'u_merges[0]'),
        quality: gl.getUniformLocation(this.terrainProg, 'u_quality'),
        dayProgress: gl.getUniformLocation(this.terrainProg, 'u_dayProgress'),
        wLightCount: gl.getUniformLocation(this.terrainProg, 'u_wLightCount'),
        wLightPos: gl.getUniformLocation(this.terrainProg, 'u_wLightPos[0]'),
        wLightCol: gl.getUniformLocation(this.terrainProg, 'u_wLightCol[0]')
      };

      this.spriteProg = this._linkProgram(SPRITE_VS, SPRITE_FS);
      this.sLoc = {
        invHalfSize: gl.getUniformLocation(this.spriteProg, 'u_invHalfSize'),
        offset: gl.getUniformLocation(this.spriteProg, 'u_offset'),
        tex: gl.getUniformLocation(this.spriteProg, 'u_tex[0]'),
        time: gl.getUniformLocation(this.spriteProg, 'u_time'),
        quality: gl.getUniformLocation(this.spriteProg, 'u_quality'),
        rimDir: gl.getUniformLocation(this.spriteProg, 'u_rimDir'),
        rimColor: gl.getUniformLocation(this.spriteProg, 'u_rimColor')
      };
      gl.useProgram(this.spriteProg);
      const slots = new Int32Array(16);
      for (let i = 0; i < 16; i++) slots[i] = i;
      gl.uniform1iv(this.sLoc.tex, slots);

      this.postBloomProg = this._linkProgram(TERRAIN_VS, POST_BLOOM_FS);
      this.pbLoc = {
        tex: gl.getUniformLocation(this.postBloomProg, 'u_tex'),
        auxTex: gl.getUniformLocation(this.postBloomProg, 'u_auxTex'),
        texel: gl.getUniformLocation(this.postBloomProg, 'u_texel'),
        pass: gl.getUniformLocation(this.postBloomProg, 'u_pass')
      };

      this.postFinalProg = this._linkProgram(TERRAIN_VS, POST_FINAL_FS);
      this.pfLoc = {
        sceneTex: gl.getUniformLocation(this.postFinalProg, 'u_sceneTex'),
        bloomTex: gl.getUniformLocation(this.postFinalProg, 'u_bloomTex'),
        time: gl.getUniformLocation(this.postFinalProg, 'u_time'),
        aspect: gl.getUniformLocation(this.postFinalProg, 'u_aspect'),
        dayProgress: gl.getUniformLocation(this.postFinalProg, 'u_dayProgress'),
        bossActive: gl.getUniformLocation(this.postFinalProg, 'u_bossActive'),
        frostFreeze: gl.getUniformLocation(this.postFinalProg, 'u_frostFreeze'),
        lowHp: gl.getUniformLocation(this.postFinalProg, 'u_lowHp'),
        bloomScale: gl.getUniformLocation(this.postFinalProg, 'u_bloomScale'),
        waveCount: gl.getUniformLocation(this.postFinalProg, 'u_waveCount'),
        waves: gl.getUniformLocation(this.postFinalProg, 'u_waves[0]')
      };

      // 2. Fullscreen quad VAO for terrain & post-processing passes
      this.fsVao = gl.createVertexArray();
      gl.bindVertexArray(this.fsVao);
      this.fsVbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.fsVbo);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

      // 3. Sprite batcher VAO / VBO / IBO
      this.spriteVao = gl.createVertexArray();
      gl.bindVertexArray(this.spriteVao);
      this.spriteVbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.spriteVbo);
      gl.bufferData(gl.ARRAY_BUFFER, this.vertData.byteLength, gl.DYNAMIC_DRAW);

      const stride = FLOATS_PER_VERT * 4;
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, stride, 0);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, stride, 8);
      gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, stride, 16);
      gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 3, gl.FLOAT, false, stride, 32);

      const indices = new Uint16Array(MAX_QUADS * INDICES_PER_QUAD);
      for (let i = 0; i < MAX_QUADS; i++) {
        const vi = i * 4;
        const ii = i * 6;
        indices[ii] = vi; indices[ii + 1] = vi + 1; indices[ii + 2] = vi + 2;
        indices[ii + 3] = vi + 2; indices[ii + 4] = vi + 1; indices[ii + 5] = vi + 3;
      }
      this.spriteIbo = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.spriteIbo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
      gl.bindVertexArray(null);

      // 4. Default GL state & pre-baked procedural stamps
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

      this._buildProceduralStamps();
      this._initTextAtlas();
      this._initLightFbos(this.viewW, this.viewH);
      if (this.qLevel >= 2) this._initPostFbos(this.viewW, this.viewH);
    }

    _createTextureFromSource(src, repeat) {
      const gl = this.gl;
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, !repeat);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
      if (repeat) {
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      } else {
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      }
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      this.stats.texturesUploaded++;
      return tex;
    }

    _getImgTex(img, repeat) {
      if (!isImageReady(img)) return this.stamps.white;
      const map = repeat ? this.repeatTexMap : this.imgTexMap;
      let tex = map.get(img);
      if (!tex) {
        tex = this._createTextureFromSource(img, !!repeat);
        map.set(img, tex);
      }
      return tex;
    }

    _resolveWpnTex(A, key, fallbackStamp) {
      const im = A && A[key];
      if (isImageReady(im)) {
        return this._getImgTex(im, false);
      }
      return fallbackStamp || null;
    }

    _bakeStamp(w, h, drawFn) {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const g = c.getContext('2d');
      drawFn(g, w, h);
      return this._createTextureFromSource(c, false);
    }

    _buildProceduralStamps() {
      const gl = this.gl;
      // 1x1 white pixel
      const wTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, wTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      this.stamps.white = wTex;

      // Soft white radial glow (tinted per quad by a_color!)
      this.stamps.glow = this._bakeStamp(128, 128, (g) => {
        const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
        gr.addColorStop(0.0, 'rgba(255,255,255,1.0)');
        gr.addColorStop(0.24, 'rgba(255,255,255,0.78)');
        gr.addColorStop(0.55, 'rgba(255,255,255,0.30)');
        gr.addColorStop(0.82, 'rgba(255,255,255,0.08)');
        gr.addColorStop(1.0, 'rgba(255,255,255,0.0)');
        g.fillStyle = gr;
        g.fillRect(0, 0, 128, 128);
      });

      // Soft dark elliptical contact shadow
      this.stamps.shadow = this._bakeStamp(96, 96, (g) => {
        const gr = g.createRadialGradient(48, 48, 4, 48, 48, 46);
        gr.addColorStop(0, 'rgba(8, 14, 18, 0.85)');
        gr.addColorStop(0.55, 'rgba(8, 14, 18, 0.44)');
        gr.addColorStop(1, 'rgba(8, 14, 18, 0.0)');
        g.fillStyle = gr;
        g.fillRect(0, 0, 96, 96);
      });

      // 4-point fairytale sparkle
      this.stamps.sparkle = this._bakeStamp(64, 64, (g) => {
        const gr = g.createRadialGradient(32, 32, 0, 32, 32, 26);
        gr.addColorStop(0, 'rgba(255,255,255,0.95)');
        gr.addColorStop(0.35, 'rgba(255,255,255,0.35)');
        gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr;
        g.fillRect(0, 0, 64, 64);
        g.fillStyle = '#ffffff';
        g.beginPath();
        g.moveTo(32, 4); g.quadraticCurveTo(34, 30, 60, 32);
        g.quadraticCurveTo(34, 34, 32, 60); g.quadraticCurveTo(30, 34, 4, 32);
        g.quadraticCurveTo(30, 30, 32, 4); g.closePath();
        g.fill();
      });

      // Painterly Studio Ghibli botanical leaf stamp (tinted per leaf color)
      this.stamps.leaf = this._bakeStamp(64, 64, (g) => {
        g.save();
        g.translate(32, 32);
        const lg = g.createLinearGradient(-22, -12, 24, 14);
        lg.addColorStop(0.0, '#d8d8d8');
        lg.addColorStop(0.45, '#ffffff');
        lg.addColorStop(1.0, '#c8c8c8');
        g.fillStyle = lg;
        g.beginPath();
        g.moveTo(-24, 2);
        g.bezierCurveTo(-12, -18, 10, -19, 26, -1);
        g.bezierCurveTo(11, 18, -12, 18, -24, 2);
        g.closePath();
        g.fill();
        // Soft sunlit upper-half watercolor highlight
        g.fillStyle = 'rgba(255, 255, 255, 0.36)';
        g.beginPath();
        g.moveTo(-18, 0);
        g.bezierCurveTo(-8, -14, 10, -14, 21, -1);
        g.quadraticCurveTo(2, 1, -18, 0);
        g.closePath();
        g.fill();
        // Warm soft botanical contour & delicate midrib + veins
        g.strokeStyle = 'rgba(34, 24, 18, 0.34)';
        g.lineWidth = 2.0;
        g.lineJoin = 'round';
        g.stroke();
        g.strokeStyle = 'rgba(42, 30, 20, 0.28)';
        g.lineWidth = 1.6;
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(-26, 3); g.quadraticCurveTo(-2, 0, 20, -1);
        g.moveTo(-7, 1); g.lineTo(1, -8);
        g.moveTo(-4, 1); g.lineTo(4, 9);
        g.moveTo(5, 0); g.lineTo(12, -7);
        g.moveTo(6, 0); g.lineTo(13, 6);
        g.stroke();
        g.restore();
      });

      // Painterly swirling seasonal petal stamp (for Cyklon Czterech Pór Roku — tinted per season!)
      this.stamps.cyclone_petal = this._bakeStamp(64, 64, (g) => {
        g.save();
        g.translate(32, 32);
        const aura = g.createRadialGradient(0, 0, 4, 0, 0, 28);
        aura.addColorStop(0, 'rgba(255, 255, 255, 0.42)');
        aura.addColorStop(1, 'rgba(255, 255, 255, 0)');
        g.fillStyle = aura;
        g.fillRect(-32, -32, 64, 64);

        // Graceful notched blossom / maple-wing petal silhouette
        const pg = g.createRadialGradient(-6, -6, 3, 2, 2, 26);
        pg.addColorStop(0.0, '#ffffff');
        pg.addColorStop(0.55, '#f4f4f4');
        pg.addColorStop(1.0, '#bfbfbf');
        g.fillStyle = pg;
        g.beginPath();
        g.moveTo(-23, 3);
        g.bezierCurveTo(-16, -18, 8, -22, 23, -8);
        g.quadraticCurveTo(16, -2, 22, 6);
        g.bezierCurveTo(9, 20, -15, 19, -23, 3);
        g.closePath();
        g.fill();

        // Soft painterly inner sheen & delicate contour
        g.fillStyle = 'rgba(255, 255, 255, 0.45)';
        g.beginPath();
        g.ellipse(-2, -5, 13, 6, -0.22, 0, Math.PI * 2);
        g.fill();

        g.strokeStyle = 'rgba(38, 26, 22, 0.30)';
        g.lineWidth = 1.8;
        g.lineJoin = 'round';
        g.beginPath();
        g.moveTo(-23, 3);
        g.bezierCurveTo(-16, -18, 8, -22, 23, -8);
        g.quadraticCurveTo(16, -2, 22, 6);
        g.bezierCurveTo(9, 20, -15, 19, -23, 3);
        g.closePath();
        g.stroke();

        // Delicate glowing center vein
        g.strokeStyle = 'rgba(255, 255, 255, 0.72)';
        g.lineWidth = 1.5;
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(-17, 2); g.quadraticCurveTo(0, -1, 14, -2);
        g.stroke();
        g.restore();
      });

      // Volumetric god-ray shaft
      this.stamps.godray = this._bakeStamp(256, 128, (g) => {
        const lat = g.createLinearGradient(0, 0, 0, 128);
        lat.addColorStop(0, 'rgba(255,255,255,0)');
        lat.addColorStop(0.28, 'rgba(255,255,255,0.52)');
        lat.addColorStop(0.50, 'rgba(255,255,255,1.0)');
        lat.addColorStop(0.72, 'rgba(255,255,255,0.52)');
        lat.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = lat;
        g.fillRect(0, 0, 256, 128);
        g.globalCompositeOperation = 'destination-in';
        const lon = g.createLinearGradient(0, 0, 256, 0);
        lon.addColorStop(0, 'rgba(255,255,255,0.95)');
        lon.addColorStop(0.55, 'rgba(255,255,255,0.55)');
        lon.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = lon;
        g.fillRect(0, 0, 256, 128);
      });

      // Glowing Musical Note ♪ (tintable white-core vector stamp for Golden Harp / Astral Symphony!)
      this.stamps.note_eighth = this._bakeStamp(64, 64, (g) => {
        const aura = g.createRadialGradient(32, 34, 2, 32, 34, 28);
        aura.addColorStop(0, 'rgba(255,255,255,0.85)');
        aura.addColorStop(0.45, 'rgba(255,255,255,0.28)');
        aura.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = aura;
        g.fillRect(0, 0, 64, 64);
        g.fillStyle = '#ffffff';
        g.strokeStyle = '#ffffff';
        g.lineCap = 'round';
        // Tilted oval notehead
        g.save();
        g.translate(25, 45);
        g.rotate(-0.34);
        g.beginPath();
        g.ellipse(0, 0, 9.2, 6.6, 0, 0, Math.PI * 2);
        g.fill();
        g.restore();
        // Vertical stem
        g.lineWidth = 4.2;
        g.beginPath();
        g.moveTo(32.5, 43);
        g.lineTo(32.5, 13);
        g.stroke();
        // Graceful curved eighth-note flag
        g.lineWidth = 4.0;
        g.beginPath();
        g.moveTo(32.5, 13);
        g.bezierCurveTo(46, 15, 50, 26, 43, 35);
        g.stroke();
      });

      // Glowing Beamed Double Note ♫ (tintable vector stamp for Harp / Symphony!)
      this.stamps.note_beamed = this._bakeStamp(64, 64, (g) => {
        const aura = g.createRadialGradient(32, 34, 2, 32, 34, 29);
        aura.addColorStop(0, 'rgba(255,255,255,0.82)');
        aura.addColorStop(0.48, 'rgba(255,255,255,0.26)');
        aura.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = aura;
        g.fillRect(0, 0, 64, 64);
        g.fillStyle = '#ffffff';
        g.strokeStyle = '#ffffff';
        g.lineCap = 'round';
        // Left & right noteheads
        for (const [nx, ny] of [[18, 46], [42, 42]]) {
          g.save();
          g.translate(nx, ny);
          g.rotate(-0.32);
          g.beginPath();
          g.ellipse(0, 0, 7.6, 5.4, 0, 0, Math.PI * 2);
          g.fill();
          g.restore();
        }
        // Twin stems
        g.lineWidth = 3.6;
        g.beginPath();
        g.moveTo(24.5, 44); g.lineTo(24.5, 17);
        g.moveTo(48.5, 40); g.lineTo(48.5, 13);
        g.stroke();
        // Angled double beam bar
        g.beginPath();
        g.moveTo(23.5, 16); g.lineTo(49.5, 12);
        g.lineTo(49.5, 18.5); g.lineTo(23.5, 22.5);
        g.closePath();
        g.fill();
      });

      // Painterly Luminous Golden Celtic Harp Emblem (128x128 sculpted gilded gradients & soft bloom!)
      this.stamps.harp_emblem = this._bakeStamp(128, 128, (g) => {
        const aura = g.createRadialGradient(64, 64, 6, 64, 64, 58);
        aura.addColorStop(0, 'rgba(255, 248, 206, 0.56)');
        aura.addColorStop(0.50, 'rgba(255, 214, 118, 0.22)');
        aura.addColorStop(1, 'rgba(255, 198, 92, 0)');
        g.fillStyle = aura;
        g.fillRect(0, 0, 128, 128);

        g.lineCap = 'round';
        g.lineJoin = 'round';

        // Shimmering vertical strings with soft outer glow
        for (let s = 0; s < 6; s++) {
          const sx = 45 + s * 8.2;
          const topY = 31 + Math.sin(s * 0.65) * 6 + s * 2.8;
          const botY = 98 - s * 6.0;
          g.strokeStyle = 'rgba(255, 242, 180, 0.34)';
          g.lineWidth = 4.2;
          g.beginPath(); g.moveTo(sx, topY); g.lineTo(sx, botY); g.stroke();
          g.strokeStyle = 'rgba(255, 254, 240, 0.90)';
          g.lineWidth = 1.5;
          g.beginPath(); g.moveTo(sx, topY); g.lineTo(sx, botY); g.stroke();
        }

        // Sculpted gilded frame outer shadow & luminous gold-ivory gradient stroke
        const traceFrame = () => {
          g.beginPath();
          g.moveTo(38, 102);
          g.quadraticCurveTo(32, 60, 39, 23);
          g.bezierCurveTo(58, 18, 76, 39, 95, 29);
          g.quadraticCurveTo(85, 74, 47, 102);
          g.closePath();
        };
        const goldG = g.createLinearGradient(30, 20, 96, 104);
        goldG.addColorStop(0.0, '#fffce0');
        goldG.addColorStop(0.35, '#ffe078');
        goldG.addColorStop(0.72, '#e8a83c');
        goldG.addColorStop(1.0, '#fff2b0');

        traceFrame();
        g.strokeStyle = 'rgba(130, 74, 18, 0.45)';
        g.lineWidth = 9.0;
        g.stroke();
        g.strokeStyle = goldG;
        g.lineWidth = 6.2;
        g.stroke();
        g.strokeStyle = 'rgba(255, 255, 242, 0.75)';
        g.lineWidth = 2.0;
        g.stroke();

        // Ornate carved scroll finial & pedestal base
        g.fillStyle = goldG;
        g.beginPath(); g.arc(39, 22, 5.2, 0, Math.PI * 2); g.fill();
        g.beginPath(); g.arc(95, 29, 4.4, 0, Math.PI * 2); g.fill();
        g.strokeStyle = goldG;
        g.lineWidth = 6.5;
        g.beginPath(); g.moveTo(29, 104); g.lineTo(57, 104); g.stroke();
        g.strokeStyle = 'rgba(255, 255, 240, 0.85)';
        g.lineWidth = 2.0;
        g.beginPath(); g.moveTo(31, 102.5); g.lineTo(55, 102.5); g.stroke();
      });

      // Iridescent Translucent Dew Bubble (for Bańka Rosy!)
      this.stamps.dew_bubble = this._bakeStamp(64, 64, (g) => {
        const bg = g.createRadialGradient(26, 24, 3, 32, 32, 25);
        bg.addColorStop(0, 'rgba(235, 255, 255, 0.25)');
        bg.addColorStop(0.68, 'rgba(115, 236, 255, 0.28)');
        bg.addColorStop(0.90, 'rgba(180, 250, 255, 0.85)');
        bg.addColorStop(1, 'rgba(120, 235, 255, 0)');
        g.fillStyle = bg;
        g.beginPath();
        g.arc(32, 32, 25, 0, Math.PI * 2);
        g.fill();
        // Crisp glossy crescent highlight
        g.strokeStyle = 'rgba(255, 255, 255, 0.94)';
        g.lineWidth = 3.2;
        g.lineCap = 'round';
        g.beginPath();
        g.arc(32, 32, 18.5, Math.PI * 1.12, Math.PI * 1.56);
        g.stroke();
        // Small secondary bounce sparkle
        g.fillStyle = 'rgba(255, 255, 255, 0.88)';
        g.beginPath();
        g.arc(41, 41, 2.8, 0, Math.PI * 2);
        g.fill();
      });

      // 6-Pointed Crystalline Ice Snowflake (for Pałac Wiecznego Szronu / Frost Pulse!)
      this.stamps.snowflake = this._bakeStamp(64, 64, (g) => {
        const aura = g.createRadialGradient(32, 32, 2, 32, 32, 28);
        aura.addColorStop(0, 'rgba(255,255,255,0.85)');
        aura.addColorStop(0.5, 'rgba(140,238,255,0.28)');
        aura.addColorStop(1, 'rgba(140,238,255,0)');
        g.fillStyle = aura;
        g.fillRect(0, 0, 64, 64);
        g.save();
        g.translate(32, 32);
        g.strokeStyle = '#ffffff';
        g.lineCap = 'round';
        for (let k = 0; k < 6; k++) {
          g.save();
          g.rotate((k * Math.PI) / 3);
          g.lineWidth = 2.6;
          g.beginPath();
          g.moveTo(0, 0); g.lineTo(0, -23);
          g.stroke();
          g.lineWidth = 2.0;
          g.beginPath();
          g.moveTo(-5.5, -13); g.lineTo(0, -18.5); g.lineTo(5.5, -13);
          g.moveTo(-4, -7.5); g.lineTo(0, -11.5); g.lineTo(4, -7.5);
          g.stroke();
          g.restore();
        }
        g.fillStyle = '#ffffff';
        g.beginPath();
        g.arc(0, 0, 3.6, 0, Math.PI * 2);
        g.fill();
        g.restore();
      });

      // Radiant 5-Pointed Fairytale Star (for Deszcz Gwiazdek / Deszcz Supernowych / Star Shards!)
      this.stamps.star5 = this._bakeStamp(64, 64, (g) => {
        const aura = g.createRadialGradient(32, 32, 2, 32, 32, 29);
        aura.addColorStop(0, 'rgba(255,255,255,0.95)');
        aura.addColorStop(0.45, 'rgba(255,232,140,0.42)');
        aura.addColorStop(1, 'rgba(255,220,100,0)');
        g.fillStyle = aura;
        g.fillRect(0, 0, 64, 64);
        g.fillStyle = '#ffffff';
        g.beginPath();
        for (let i = 0; i < 10; i++) {
          const rad = i % 2 === 0 ? 23 : 9.8;
          const a = -Math.PI * 0.5 + (i * Math.PI) / 5;
          const px = 32 + Math.cos(a) * rad;
          const py = 32 + Math.sin(a) * rad;
          if (i === 0) g.moveTo(px, py);
          else g.lineTo(px, py);
        }
        g.closePath();
        g.fill();
      });

      // Luminous Emerald-Gold Ancient Oak Spirit Acorn (for Gniew Pradawnego Dębu!)
      this.stamps.acorn_evo = this._bakeStamp(64, 64, (g) => {
        const aura = g.createRadialGradient(32, 32, 3, 32, 32, 29);
        aura.addColorStop(0, 'rgba(190, 255, 130, 0.72)');
        aura.addColorStop(0.55, 'rgba(110, 230, 90, 0.28)');
        aura.addColorStop(1, 'rgba(90, 210, 75, 0)');
        g.fillStyle = aura;
        g.fillRect(0, 0, 64, 64);
        // Sprouting luminous oak leaves behind cap
        g.fillStyle = '#8ef56a';
        for (const sgn of [-1, 1]) {
          g.save();
          g.translate(22, 32 + sgn * 8);
          g.rotate(sgn * 0.75);
          g.beginPath();
          g.ellipse(0, 0, 11, 5.5, 0, 0, Math.PI * 2);
          g.fill();
          g.restore();
        }
        // Glowing emerald-gold nut body (oriented along +X for pr.angle!)
        const nutG = g.createRadialGradient(39, 29, 2, 37, 32, 16);
        nutG.addColorStop(0, '#f4ffd6');
        nutG.addColorStop(0.55, '#96e868');
        nutG.addColorStop(1, '#3e8e38');
        g.fillStyle = nutG;
        g.beginPath();
        g.ellipse(38, 32, 14, 11.5, 0, 0, Math.PI * 2);
        g.fill();
        // Ornate golden-brown cap
        g.fillStyle = '#c98e3a';
        g.beginPath();
        g.ellipse(25, 32, 8.5, 13.5, 0, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = '#ffe696';
        g.lineWidth = 2;
        g.stroke();
        // Stem
        g.strokeStyle = '#ffe082';
        g.lineWidth = 3.2;
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(17, 32); g.lineTo(10, 32);
        g.stroke();
      });

      // Painterly Fairytale Glowing Firefly with Veined Gossamer Wings & Honey-Lantern Abdomen
      this.stamps.firefly_bug = this._bakeStamp(96, 96, (g) => {
        const aura = g.createRadialGradient(48, 52, 4, 48, 50, 44);
        aura.addColorStop(0.0, 'rgba(255, 252, 224, 0.92)');
        aura.addColorStop(0.38, 'rgba(255, 226, 126, 0.44)');
        aura.addColorStop(0.75, 'rgba(255, 190, 82, 0.14)');
        aura.addColorStop(1.0, 'rgba(255, 180, 60, 0)');
        g.fillStyle = aura;
        g.fillRect(0, 0, 96, 96);

        // Iridescent veined gossamer fairy wings (left & right)
        for (const sgn of [-1, 1]) {
          g.save();
          g.translate(48 + sgn * 15, 38);
          g.rotate(sgn * 0.52);
          const wg = g.createRadialGradient(sgn * -3, -2, 2, 0, 0, 22);
          wg.addColorStop(0.0, 'rgba(255, 255, 255, 0.88)');
          wg.addColorStop(0.55, 'rgba(218, 252, 255, 0.56)');
          wg.addColorStop(1.0, 'rgba(195, 238, 255, 0.16)');
          g.fillStyle = wg;
          g.beginPath();
          g.ellipse(0, 0, 19, 8.5, 0, 0, Math.PI * 2);
          g.fill();
          g.strokeStyle = 'rgba(255, 255, 255, 0.65)';
          g.lineWidth = 1.2;
          g.stroke();
          // Delicate wing vein
          g.strokeStyle = 'rgba(255, 250, 220, 0.52)';
          g.lineWidth = 1.0;
          g.beginPath();
          g.moveTo(-sgn * 14, 1); g.quadraticCurveTo(0, -2, sgn * 14, 0);
          g.stroke();
          g.restore();
        }

        // Tiny warm-shaded head & cute curved antennae
        g.strokeStyle = 'rgba(255, 238, 175, 0.85)';
        g.lineWidth = 1.6;
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(45, 34); g.quadraticCurveTo(40, 24, 35, 22);
        g.moveTo(51, 34); g.quadraticCurveTo(56, 24, 61, 22);
        g.stroke();
        g.fillStyle = '#ffe4a8';
        g.beginPath(); g.arc(48, 36, 5.4, 0, Math.PI * 2); g.fill();

        // Glowing honey-gold lantern abdomen (soft multi-stop radial gradient)
        const bodyG = g.createRadialGradient(46, 52, 2, 48, 54, 17);
        bodyG.addColorStop(0.0, '#ffffff');
        bodyG.addColorStop(0.45, '#fff6c2');
        bodyG.addColorStop(0.82, '#ffd068');
        bodyG.addColorStop(1.0, 'rgba(255, 175, 58, 0.65)');
        g.fillStyle = bodyG;
        g.beginPath();
        g.ellipse(48, 53, 9.5, 15.5, 0, 0, Math.PI * 2);
        g.fill();
      });

      // Painterly Watercolor Solar Meteor / Falling Star Head (128x128 organic flame plumes & pearl core!)
      this.stamps.comet_head = this._bakeStamp(128, 128, (g) => {
        const aura = g.createRadialGradient(74, 64, 6, 64, 64, 58);
        aura.addColorStop(0.0, 'rgba(255, 255, 245, 1.0)');
        aura.addColorStop(0.28, 'rgba(255, 232, 138, 0.85)');
        aura.addColorStop(0.62, 'rgba(255, 132, 54, 0.36)');
        aura.addColorStop(1.0, 'rgba(255, 78, 28, 0)');
        g.fillStyle = aura;
        g.fillRect(0, 0, 128, 128);

        // Soft layered watercolor flame plumes sweeping backward (-X) with organic curled wisps
        const drawPlume = (topY, botY, tipX, col0, col1) => {
          const fg = g.createLinearGradient(96, 64, tipX, 64);
          fg.addColorStop(0.0, col0);
          fg.addColorStop(0.65, col1);
          fg.addColorStop(1.0, 'rgba(255, 100, 32, 0)');
          g.fillStyle = fg;
          g.beginPath();
          g.moveTo(98, 64);
          g.bezierCurveTo(86, topY, 52, topY - 4, tipX, 64 - (64 - topY) * 0.48);
          g.quadraticCurveTo(tipX + 22, 64, tipX, 64 + (botY - 64) * 0.48);
          g.bezierCurveTo(52, botY + 4, 86, botY, 98, 64);
          g.closePath();
          g.fill();
        };
        drawPlume(30, 98, 12, 'rgba(255, 152, 64, 0.82)', 'rgba(255, 96, 36, 0.42)');
        drawPlume(40, 88, 26, 'rgba(255, 224, 118, 0.90)', 'rgba(255, 146, 52, 0.46)');

        // Swirling warm core with gentle 4-point star kiss
        const coreG = g.createRadialGradient(78, 62, 2, 76, 64, 22);
        coreG.addColorStop(0.0, '#ffffff');
        coreG.addColorStop(0.55, '#fff6cc');
        coreG.addColorStop(0.88, 'rgba(255, 206, 98, 0.62)');
        coreG.addColorStop(1.0, 'rgba(255, 170, 64, 0)');
        g.fillStyle = coreG;
        g.beginPath(); g.arc(76, 64, 22, 0, Math.PI * 2); g.fill();
      });

      // Painterly Faceted Arcane Crystal Prism Emitter (128x128 pearlescent glass & soft spectral glow!)
      this.stamps.crystal_prism = this._bakeStamp(128, 128, (g) => {
        g.save();
        g.translate(64, 64);
        // Soft dreamy iridescent aura behind crystal
        const aura = g.createRadialGradient(4, 0, 6, 0, 0, 56);
        aura.addColorStop(0.0, 'rgba(235, 250, 255, 0.72)');
        aura.addColorStop(0.45, 'rgba(176, 212, 255, 0.34)');
        aura.addColorStop(0.78, 'rgba(196, 154, 255, 0.16)');
        aura.addColorStop(1.0, 'rgba(120, 190, 255, 0)');
        g.fillStyle = aura;
        g.fillRect(-64, -64, 128, 128);

        // Beveled 6-point fairytale arcane crystal silhouette pointing along +X
        const traceGem = () => {
          g.beginPath();
          g.moveTo(46, 0);
          g.quadraticCurveTo(22, -26, -12, -38);
          g.quadraticCurveTo(-32, -34, -36, -16);
          g.quadraticCurveTo(-40, 0, -36, 16);
          g.quadraticCurveTo(-32, 34, -12, 38);
          g.quadraticCurveTo(22, 26, 46, 0);
          g.closePath();
        };

        const bodyG = g.createLinearGradient(-34, -36, 42, 36);
        bodyG.addColorStop(0.0, '#f5feff');
        bodyG.addColorStop(0.32, '#c8f2ff');
        bodyG.addColorStop(0.68, '#a6c6ff');
        bodyG.addColorStop(1.0, '#8d96e8');
        traceGem();
        g.fillStyle = bodyG;
        g.fill();

        // Soft upper luminous specular facet
        const hiG = g.createLinearGradient(-22, -34, 24, 2);
        hiG.addColorStop(0.0, 'rgba(255, 255, 255, 0.92)');
        hiG.addColorStop(1.0, 'rgba(225, 248, 255, 0.22)');
        g.fillStyle = hiG;
        g.beginPath();
        g.moveTo(41, -1);
        g.quadraticCurveTo(18, -22, -11, -33);
        g.lineTo(-24, -10);
        g.lineTo(4, -2);
        g.closePath();
        g.fill();

        // Soft lower lavender-indigo crystal refraction facet
        const shG = g.createLinearGradient(-16, 4, 28, 34);
        shG.addColorStop(0.0, 'rgba(122, 134, 224, 0.36)');
        shG.addColorStop(1.0, 'rgba(164, 118, 240, 0.16)');
        g.fillStyle = shG;
        g.beginPath();
        g.moveTo(41, 1);
        g.lineTo(4, 2);
        g.lineTo(-24, 10);
        g.lineTo(-11, 33);
        g.quadraticCurveTo(18, 22, 41, 1);
        g.closePath();
        g.fill();

        // Inner soft spectral prism sheen near exit tip (smooth watercolor fan, no harsh dots!)
        const specG = g.createLinearGradient(22, -18, 22, 18);
        specG.addColorStop(0.0, 'rgba(255, 96, 120, 0.55)');
        specG.addColorStop(0.32, 'rgba(255, 232, 92, 0.55)');
        specG.addColorStop(0.66, 'rgba(72, 235, 255, 0.55)');
        specG.addColorStop(1.0, 'rgba(186, 102, 255, 0.55)');
        g.fillStyle = specG;
        g.beginPath();
        g.moveTo(40, 0);
        g.lineTo(14, -14);
        g.lineTo(14, 14);
        g.closePath();
        g.fill();

        // Gentle warm-indigo painterly contour + inner silver highlight edge
        traceGem();
        g.strokeStyle = 'rgba(54, 68, 122, 0.62)';
        g.lineWidth = 3.2;
        g.lineJoin = 'round';
        g.stroke();

        // Crisp pearlescent pinpoint glint at upper bevel
        g.fillStyle = 'rgba(255, 255, 255, 0.94)';
        g.beginPath(); g.ellipse(-6, -15, 7, 3.2, -0.35, 0, Math.PI * 2); g.fill();
        g.restore();
      });

      // Helper: draw a razor-tapered physical claw crescent along an arc (Studio Ghibli dark-ink style!)
      const drawTaperedClawArc = (g, cx, cy, rad, a0, a1, maxThick, inkCol, bodyCol, edgeCol) => {
        const steps = 16;
        const outer = [];
        const inner = [];
        for (let s = 0; s <= steps; s++) {
          const t = s / steps;
          const ang = a0 + (a1 - a0) * t;
          // Sharp needle taper at both ends, bold meaty curve around 62% of the swipe
          const profile = Math.sin(Math.pow(t, 0.82) * Math.PI);
          const halfT = maxThick * 0.5 * profile;
          const ca = Math.cos(ang), sa = Math.sin(ang);
          outer.push([cx + ca * (rad + halfT), cy + sa * (rad + halfT)]);
          inner.push([cx + ca * (rad - halfT), cy + sa * (rad - halfT)]);
        }
        const trace = () => {
          g.beginPath();
          g.moveTo(outer[0][0], outer[0][1]);
          for (let s = 1; s < outer.length; s++) g.lineTo(outer[s][0], outer[s][1]);
          for (let s = inner.length - 1; s >= 0; s--) g.lineTo(inner[s][0], inner[s][1]);
          g.closePath();
        };
        trace();
        g.fillStyle = bodyCol;
        g.fill();
        g.strokeStyle = inkCol;
        g.lineWidth = 3.2;
        g.lineJoin = 'round';
        g.stroke();

        // Crisp bone-ivory / gold cutting ridge along the leading edge
        g.strokeStyle = edgeCol;
        g.lineWidth = Math.max(1.6, maxThick * 0.28);
        g.lineCap = 'round';
        g.beginPath();
        const iStart = Math.floor(steps * 0.22);
        const iEnd = Math.floor(steps * 0.92);
        for (let s = iStart; s <= iEnd; s++) {
          const p = outer[s];
          const pIn = inner[s];
          const mx = p[0] * 0.72 + pIn[0] * 0.28;
          const my = p[1] * 0.72 + pIn[1] * 0.28;
          if (s === iStart) g.moveTo(mx, my); else g.lineTo(mx, my);
        }
        g.stroke();
      };

      // 6-Frame HD Animated Physical Claw Slash Strip (1536x256 = 6 frames of 256x256, parametric arcSpan!)
      const bakeClawStrip = (evo, arcSpan) => this._bakeStamp(1536, 256, (g) => {
        g.scale(2, 2);
        const inkCol = evo ? '#420916' : '#26140e';
        const bodyCol = evo ? '#e8344e' : '#e4b36c';
        const edgeCol = evo ? '#ffe686' : '#fffaf0';
        const claws = evo ? [-1.5, -0.5, 0.5, 1.5] : [-1, 0, 1];
        const halfSpan = Math.max(0.32, (arcSpan || 1.6) * 0.5);
        // Normalized 6-frame swipe progress within [-halfSpan, +halfSpan]
        const startNorm = [-1.00, -0.94, -0.88, -0.52, -0.08,  0.34];
        const endNorm   = [-0.28,  0.32,  0.96,  1.00,  1.00,  1.00];
        const thickSc   = [ 0.72,  0.94,  1.08,  0.80,  0.50,  0.28];
        for (let f = 0; f < 6; f++) {
          g.save();
          g.translate(f * 128, 0);
          g.beginPath(); g.rect(0, 0, 128, 128); g.clip();
          const cx = 22, cy = 64;
          const alpha = f === 0 ? 0.88 : (f <= 2 ? 1.0 : (f === 3 ? 0.92 : (f === 4 ? 0.64 : 0.34)));
          g.globalAlpha = alpha;
          for (let ci = 0; ci < claws.length; ci++) {
            const c = claws[ci];
            const rad = (evo ? 74 : 72) + c * (evo ? 13.5 : 17.5);
            const thick = (Math.abs(c) < 0.6 ? 12.2 : 9.4) * thickSc[f];
            const stagger = c * Math.min(0.06, halfSpan * 0.08);
            const a0 = startNorm[f] * halfSpan + stagger;
            const a1 = endNorm[f] * halfSpan + stagger;
            if (a1 > a0 + 0.08) {
              drawTaperedClawArc(g, cx, cy, rad, a0, a1, thick, inkCol, bodyCol, edgeCol);
            }
          }
          // Hand-drawn comic ink speed-lines & bone-scratch flecks in peak frames (1..3)
          if (f >= 1 && f <= 3) {
            const s0 = startNorm[f] * halfSpan;
            const s1 = endNorm[f] * halfSpan;
            g.strokeStyle = inkCol;
            g.lineWidth = 1.6;
            g.lineCap = 'round';
            g.globalAlpha = alpha * 0.56;
            g.beginPath();
            g.arc(cx, cy, 100, s0 + 0.06, s1 - 0.04);
            g.stroke();
            g.beginPath();
            g.arc(cx, cy, 46, s0 + 0.08, s1 - 0.06);
            g.stroke();
            const tipAng = s1 - 0.04;
            const tx = cx + Math.cos(tipAng) * 76;
            const ty = cy + Math.sin(tipAng) * 76;
            g.fillStyle = edgeCol;
            g.strokeStyle = inkCol;
            g.lineWidth = 1.5;
            g.beginPath();
            g.moveTo(tx - 6.5, ty); g.lineTo(tx, ty - 3.8); g.lineTo(tx + 7.5, ty); g.lineTo(tx, ty + 3.8); g.closePath();
            g.fill(); g.stroke();
          }
          g.restore();
        }
      });
      this.stamps.claw_strip_s = bakeClawStrip(false, 0.88);
      this.stamps.claw_strip_m = bakeClawStrip(false, 1.56);
      this.stamps.claw_strip_l = bakeClawStrip(false, 2.38);
      this.stamps.claw_strip = this.stamps.claw_strip_m;
      this.stamps.claw_evo_strip = bakeClawStrip(true, 2.48);

      // 6-Frame HD Animated Painted Fluffy Foxtail Sweep Strip (1536x256 = 6 frames of 256x256, centered strictly on angle 0!)
      const bakeTailStrip = (evo, sweepArc) => this._bakeStamp(1536, 256, (g) => {
        g.scale(2, 2);
        const inkCol = evo ? '#3b150b' : '#2e180e';
        const furDark = evo ? '#c83b18' : '#c24d18';
        const furMain = evo ? '#ff7c24' : '#e87226';
        const furHi   = evo ? '#ffd256' : '#f7ad4c';
        const tipCream = '#fff7e6';
        const tipShade = '#ecd8b8';

        const drawSilkyFoxtailArc = (rad, aTail, aHead, widthPx, drawTip) => {
          const span = Math.max(0.18, aHead - aTail);
          const steps = Math.max(18, Math.min(40, Math.round(span * 14)));
          const outPts = [];
          const inPts = [];
          for (let s = 0; s <= steps; s++) {
            const t = s / steps;
            const ang = aTail + span * t;
            const plume = Math.sin(Math.pow(t, 0.65) * Math.PI);
            const smoothWave = Math.sin(t * Math.PI * 3.0) * 0.05 * plume;
            const halfW = widthPx * 0.5 * (0.12 + 0.94 * plume + smoothWave);
            const ca = Math.cos(ang), sa = Math.sin(ang);
            outPts.push([64 + ca * (rad + halfW), 64 + sa * (rad + halfW)]);
            inPts.push([64 + ca * (rad - halfW * 0.78), 64 + sa * (rad - halfW * 0.78)]);
          }
          const tracePoly = (oArr, iArr) => {
            g.beginPath();
            g.moveTo(oArr[0][0], oArr[0][1]);
            for (let s = 1; s < oArr.length; s++) g.lineTo(oArr[s][0], oArr[s][1]);
            for (let s = iArr.length - 1; s >= 0; s--) g.lineTo(iArr[s][0], iArr[s][1]);
            g.closePath();
          };

          tracePoly(outPts, inPts);
          g.fillStyle = furMain;
          g.fill();

          g.save();
          g.clip();
          g.strokeStyle = furDark;
          g.lineWidth = Math.max(2.0, widthPx * 0.30);
          g.lineCap = 'round';
          g.beginPath();
          for (let s = 1; s < steps - 1; s++) {
            const mx = inPts[s][0] * 0.78 + outPts[s][0] * 0.22;
            const my = inPts[s][1] * 0.78 + outPts[s][1] * 0.22;
            if (s === 1) g.moveTo(mx, my); else g.lineTo(mx, my);
          }
          g.stroke();

          g.strokeStyle = furHi;
          g.lineWidth = Math.max(1.8, widthPx * 0.26);
          g.beginPath();
          for (let s = 2; s < steps - 2; s++) {
            const mx = outPts[s][0] * 0.72 + inPts[s][0] * 0.28;
            const my = outPts[s][1] * 0.72 + inPts[s][1] * 0.28;
            if (s === 2) g.moveTo(mx, my); else g.lineTo(mx, my);
          }
          g.stroke();

          if (drawTip && steps >= 10) {
            const tipStart = Math.floor(steps * 0.62);
            const tipOut = outPts.slice(tipStart);
            const tipIn = inPts.slice(tipStart);
            const seamIdx = Math.max(0, tipStart - 2);
            const seamMid = [
              (outPts[seamIdx][0] + inPts[seamIdx][0]) * 0.5,
              (outPts[seamIdx][1] + inPts[seamIdx][1]) * 0.5
            ];
            g.beginPath();
            g.moveTo(tipOut[0][0], tipOut[0][1]);
            for (let s = 1; s < tipOut.length; s++) g.lineTo(tipOut[s][0], tipOut[s][1]);
            for (let s = tipIn.length - 1; s >= 0; s--) g.lineTo(tipIn[s][0], tipIn[s][1]);
            g.lineTo(seamMid[0], seamMid[1]);
            g.closePath();
            g.fillStyle = tipCream;
            g.fill();
            g.strokeStyle = tipShade;
            g.lineWidth = 1.8;
            g.beginPath();
            for (let s = 0; s < tipIn.length; s++) {
              if (s === 0) g.moveTo(tipIn[s][0], tipIn[s][1]); else g.lineTo(tipIn[s][0], tipIn[s][1]);
            }
            g.stroke();
          }
          g.restore();

          tracePoly(outPts, inPts);
          g.lineWidth = 1.9;
          g.strokeStyle = inkCol;
          g.lineJoin = 'round';
          g.stroke();

          if (span >= 0.75) {
            for (const wIdx of [Math.floor(steps * 0.42), Math.floor(steps * 0.66)]) {
              const base = outPts[wIdx];
              const prev = outPts[Math.max(0, wIdx - 3)];
              const dx = prev[0] - base[0];
              const dy = prev[1] - base[1];
              const dl = Math.hypot(dx, dy) || 1;
              const nx = -dy / dl, ny = dx / dl;
              const wx = base[0] + (dx / dl) * 8 + nx * 2.2;
              const wy = base[1] + (dy / dl) * 8 + ny * 2.2;
              g.fillStyle = wIdx > steps * 0.6 ? tipCream : furHi;
              g.strokeStyle = inkCol;
              g.lineWidth = 1.4;
              g.beginPath();
              g.moveTo(base[0], base[1]);
              g.quadraticCurveTo(base[0] + (dx / dl) * 3.5 + nx * 2.4, base[1] + (dy / dl) * 3.5 + ny * 2.4, wx, wy);
              g.quadraticCurveTo(base[0] + (dx / dl) * 4.5 - nx * 0.8, base[1] + (dy / dl) * 4.5 - ny * 0.8, prev[0], prev[1]);
              g.closePath();
              g.fill();
              g.stroke();
            }
          }
        };

        const totalArc = clamp(sweepArc || 2.8, 0.9, 6.0);
        const halfA = totalArc * 0.5;
        // Sweep cleanly from -halfA to +halfA (centered right along ms.angle!)
        const headFrac = [0.35, 0.74, 0.96, 1.00, 1.02, 1.04];
        const tailFrac = [0.00, 0.00, 0.04, 0.24, 0.58, 0.78];
        const widths   = [16,   21,   23,   19,   13,   9];

        for (let f = 0; f < 6; f++) {
          g.save();
          g.translate(f * 128, 0);
          g.beginPath(); g.rect(0, 0, 128, 128); g.clip();
          const alpha = f === 0 ? 0.90 : (f <= 3 ? 0.98 : (f === 4 ? 0.68 : 0.34));
          g.globalAlpha = alpha;
          const tailA = -halfA + tailFrac[f] * totalArc;
          const headA = -halfA + headFrac[f] * totalArc;
          // Cap visual ribbon span so very wide Lv 5 arcs sweep smoothly as a dramatic ~250° comet-tail instead of overlapping itself
          const clampedTailA = Math.max(tailA, headA - Math.min(totalArc, 3.65));

          // Sweeping parchment-white & ink wind-gust ribbons strictly inside [-halfA, +halfA]!
          g.strokeStyle = 'rgba(255, 248, 232, 0.76)';
          g.lineWidth = f <= 3 ? 3.0 : 1.8;
          g.lineCap = 'round';
          g.beginPath();
          g.arc(64, 64, 54, clampedTailA + 0.05, headA + 0.04);
          g.stroke();

          g.strokeStyle = 'rgba(255, 244, 220, 0.48)';
          g.lineWidth = 1.9;
          g.beginPath();
          g.arc(64, 64, 30, clampedTailA + 0.04, headA - 0.04);
          g.stroke();

          g.strokeStyle = 'rgba(54, 28, 16, 0.46)';
          g.lineWidth = 1.4;
          g.beginPath();
          g.arc(64, 64, 57.5, clampedTailA + 0.08, headA + 0.02);
          g.stroke();

          if (f <= 4) {
            drawSilkyFoxtailArc(43, clampedTailA, headA, widths[f], f <= 3);
            if (evo && f >= 1 && f <= 4) {
              drawSilkyFoxtailArc(43, clampedTailA + Math.PI, headA + Math.PI, widths[f] * 0.88, f <= 3);
            }
          }
          g.restore();
        }
      });
      this.stamps.tail_strip_s = bakeTailStrip(false, 1.15);
      this.stamps.tail_strip_m = bakeTailStrip(false, 2.85);
      this.stamps.tail_strip_l = bakeTailStrip(false, 5.55);
      this.stamps.tail_strip = this.stamps.tail_strip_m;
      this.stamps.tail_evo_strip = bakeTailStrip(true, 5.95);

      // Soft Painterly Physical Dust Puff (normal blend, warm cartoon cloud — NOT glowing neon!)
      this.stamps.dust_puff = this._bakeStamp(64, 64, (g) => {
        // Soft multi-lobe dust cloud silhouette
        const lobes = [
          [32, 34, 17], [22, 36, 13], [42, 35, 13], [28, 25, 12], [38, 26, 11]
        ];
        // Gentle warm brown ink rim
        g.fillStyle = 'rgba(130, 102, 76, 0.58)';
        for (const [lx, ly, lr] of lobes) {
          g.beginPath(); g.arc(lx, ly + 2, lr + 2.2, 0, Math.PI * 2); g.fill();
        }
        // Soft parchment-cream cloud fill
        const cg = g.createRadialGradient(28, 26, 4, 32, 34, 24);
        cg.addColorStop(0, 'rgba(255, 250, 238, 0.94)');
        cg.addColorStop(0.65, 'rgba(232, 214, 186, 0.88)');
        cg.addColorStop(1, 'rgba(196, 172, 140, 0.72)');
        g.fillStyle = cg;
        for (const [lx, ly, lr] of lobes) {
          g.beginPath(); g.arc(lx, ly, lr, 0, Math.PI * 2); g.fill();
        }
      });

      // Crisp Dark-Outlined Physical Chip / Splinter (for claw bone chips & acorn shell fragments!)
      this.stamps.phys_chip = this._bakeStamp(32, 32, (g) => {
        g.save();
        g.translate(16, 16);
        g.fillStyle = '#ffffff';
        g.strokeStyle = '#2d1c14';
        g.lineWidth = 2.6;
        g.lineJoin = 'round';
        g.beginPath();
        g.moveTo(11, -1);
        g.lineTo(2, -7);
        g.lineTo(-10, -3);
        g.lineTo(-7, 6);
        g.lineTo(5, 7);
        g.closePath();
        g.fill();
        g.stroke();
        g.restore();
      });

      // Pre-bake HD painterly pickup stamps using LisekVFX art (100% identical visuals, 20x faster!)
      const vfx = global.LisekVFX;
      if (vfx && typeof vfx.drawPickup === 'function') {
        const bakePk = (w, type, tier) => this._bakeStamp(w, w, (g) => {
          g.save();
          g.scale(w / 68, w / 68);
          vfx.drawPickup(g, type, 34, 36, tier, 0.3);
          g.restore();
        });
        this.stamps.xp0 = bakePk(80, 'xp', 0);
        this.stamps.xp1 = bakePk(80, 'xp', 1);
        this.stamps.xp2 = bakePk(88, 'xp', 2);
        this.stamps.berry = bakePk(80, 'berry', 0);
        this.stamps.magnet = bakePk(88, 'magnet', 0);
        this.stamps.stardust = bakePk(88, 'stardust', 0);
      }
      if (vfx) {
        if (typeof vfx.drawSpellAcorn === 'function') {
          this.stamps.acorn = this._bakeStamp(48, 48, (g) => { vfx.drawSpellAcorn(g, 24, 24, 0, null, 0); });
        }
        if (typeof vfx.drawSpellBee === 'function') {
          this.stamps.bee = this._bakeStamp(56, 56, (g) => { vfx.drawSpellBee(g, 28, 28, 0, null, 0.15); });
        }
        if (typeof vfx.drawSpellBoomerang === 'function') {
          this.stamps.boomerang = this._bakeStamp(72, 72, (g) => { vfx.drawSpellBoomerang(g, 36, 36, 0, null, 0, 3); });
          this.stamps.boomerang_evo = this._bakeStamp(80, 80, (g) => { vfx.drawSpellBoomerang(g, 40, 40, 0, null, 0, 6); });
        }
        if (typeof vfx.drawSpellLantern === 'function') {
          this.stamps.lantern = this._bakeStamp(64, 64, (g) => { vfx.drawSpellLantern(g, 32, 32, 0, 0, false); });
          this.stamps.lantern_evo = this._bakeStamp(72, 72, (g) => { vfx.drawSpellLantern(g, 36, 36, 0, 0, true); });
        }
        if (typeof vfx.drawSpellCrescent === 'function') {
          this.stamps.crescent = this._bakeStamp(128, 128, (g) => { vfx.drawSpellCrescent(g, 64, 64, 0, 44, 0.85, 0); });
        }
        if (typeof vfx.drawEnemyProjectile === 'function') {
          // Bake ALL 8 enemy/boss projectile types into 64x64 unclipped stamps (incl. crystal, feather, acorn!)
          for (const k of ['orb', 'thorn', 'frost', 'star', 'spore', 'crystal', 'feather', 'acorn']) {
            this.stamps['ep_' + k] = this._bakeStamp(64, 64, (g) => {
              vfx.drawEnemyProjectile(g, { kind: k, x: 32, y: 32, angle: 0, r: 11 }, 0.4);
            });
          }
        }
        // 6 Fairytale Joke Weapons: HD Hand-Painted Dark-Inked Physical Stamps (Normal Blend!)
        if (typeof vfx.drawMeleeSlash === 'function') {
          const bakeSkilletStrip = (evo) => this._bakeStamp(1536, 256, (g) => {
            g.scale(2, 2);
            for (let f = 0; f < 6; f++) {
              g.save();
              g.translate(f * 128, 0);
              g.beginPath(); g.rect(0, 0, 128, 128); g.clip();
              g.translate(64, 64);
              g.scale(0.74, 0.74);
              vfx.drawMeleeSlash(g, {
                kind: 'skillet',
                x: 0,
                y: 0,
                angle: 0,
                range: 54,
                arcWidth: evo ? 3.1 : 1.75,
                evolved: evo,
                t: (f + 0.5) / 6,
                dur: 1.0
              }, 0);
              g.restore();
            }
          });
          this.stamps.skillet_strip = bakeSkilletStrip(false);
          this.stamps.wok_strip = bakeSkilletStrip(true);
        }
        if (typeof vfx.drawJokeObject === 'function') {
          this.stamps.duck = this._bakeStamp(96, 96, (g) => {
            g.save(); g.translate(48, 50); g.scale(1.9, 1.9);
            vfx.drawJokeObject(g, 'duck', 0, 0, { radius: 17, vx: 1, wobble: 0, evolved: false, time: 0 });
            g.restore();
          });
          this.stamps.duck_evo = this._bakeStamp(96, 96, (g) => {
            g.save(); g.translate(48, 56); g.scale(1.75, 1.75);
            vfx.drawJokeObject(g, 'duck', 0, 0, { radius: 17, vx: 1, wobble: 0, evolved: true, time: 0 });
            g.restore();
          });
          this.stamps.banana_peel = this._bakeStamp(96, 96, (g) => {
            g.save(); g.translate(48, 52); g.scale(1.9, 1.9);
            vfx.drawJokeObject(g, 'banana', 0, 0, { radius: 22, rot: 0, evolved: false, time: 0 });
            g.restore();
          });
          this.stamps.banana_peel_evo = this._bakeStamp(96, 96, (g) => {
            g.save(); g.translate(48, 58); g.scale(1.75, 1.75);
            vfx.drawJokeObject(g, 'banana', 0, 0, { radius: 22, rot: 0, evolved: true, time: 0 });
            g.restore();
          });
          this.stamps.slipper = this._bakeStamp(96, 96, (g) => {
            g.save(); g.translate(48, 48); g.scale(2.0, 2.0);
            vfx.drawJokeObject(g, 'slipper', 0, 0, { radius: 16, spin: 0, evolved: false, time: 0 });
            g.restore();
          });
          this.stamps.slipper_evo = this._bakeStamp(96, 96, (g) => {
            g.save(); g.translate(48, 48); g.scale(2.0, 2.0);
            vfx.drawJokeObject(g, 'slipper', 0, 0, { radius: 16, spin: 0, evolved: true, time: 0 });
            g.restore();
          });
          this.stamps.puffball = this._bakeStamp(96, 96, (g) => {
            g.save(); g.translate(48, 56); g.scale(1.9, 1.9);
            vfx.drawJokeObject(g, 'puffball', 0, 0, { radius: 15, hopY: 0, evolved: false, time: 0 });
            g.restore();
          });
          this.stamps.puffball_evo = this._bakeStamp(96, 96, (g) => {
            g.save(); g.translate(48, 56); g.scale(1.9, 1.9);
            vfx.drawJokeObject(g, 'puffball', 0, 0, { radius: 15, hopY: 0, evolved: true, time: 0 });
            g.restore();
          });
          this.stamps.spore_cloud = this._bakeStamp(192, 192, (g) => {
            vfx.drawJokeObject(g, 'spore_cloud', 96, 96, { radius: 82, rot: 0, evolved: false, time: 0 });
          });
          this.stamps.spore_cloud_evo = this._bakeStamp(192, 192, (g) => {
            vfx.drawJokeObject(g, 'spore_cloud', 96, 96, { radius: 82, rot: 0, evolved: true, time: 0 });
          });
          this.stamps.broom = this._bakeStamp(128, 128, (g) => {
            g.save(); g.translate(64, 64); g.scale(1.75, 1.75);
            vfx.drawJokeObject(g, 'broom', 0, 0, { angle: 0, evolved: false, time: 0 });
            g.restore();
          });
          this.stamps.broom_evo = this._bakeStamp(128, 128, (g) => {
            g.save(); g.translate(64, 64); g.scale(1.55, 1.55);
            vfx.drawJokeObject(g, 'broom', 0, 0, { angle: 0, evolved: true, time: 0 });
            g.restore();
          });
          this.stamps.pancake = this._bakeStamp(96, 96, (g) => {
            g.save(); g.translate(48, 50); g.scale(2.1, 2.1);
            vfx.drawJokeObject(g, 'pancake', 0, 0, { seed: 0, time: 0 });
            g.restore();
          });
          this.stamps.deflected = this._bakeStamp(72, 72, (g) => {
            g.save(); g.translate(36, 36); g.scale(1.85, 1.85);
            vfx.drawJokeObject(g, 'deflected', 0, 0, { radius: 13, angle: 0, time: 0 });
            g.restore();
          });
          this.stamps.dizzy_star = this._bakeStamp(48, 48, (g) => {
            g.save(); g.translate(24, 24);
            g.fillStyle = '#ffffff';
            g.strokeStyle = '#281810';
            g.lineWidth = 3.2;
            g.lineJoin = 'round';
            g.beginPath();
            for (let s = 0; s < 10; s++) {
              const a = (s / 10) * Math.PI * 2 - Math.PI * 0.5;
              const rr = (s & 1) ? 7.2 : 16.5;
              const px = Math.cos(a) * rr;
              const py = Math.sin(a) * rr;
              if (s === 0) g.moveTo(px, py); else g.lineTo(px, py);
            }
            g.closePath();
            g.fill();
            g.stroke();
            g.restore();
          });
        }
        if (typeof vfx.drawSummonObject === 'function') {
          this.stamps.turret_base = this._bakeStamp(128, 128, (g) => {
            g.save(); g.translate(64, 92); g.scale(2.1, 2.1);
            vfx.drawSummonObject(g, 'turret_base', 0, 0, { evolved: false, time: 0 });
            g.restore();
          });
          this.stamps.turret_base_evo = this._bakeStamp(128, 128, (g) => {
            g.save(); g.translate(64, 94); g.scale(2.05, 2.05);
            vfx.drawSummonObject(g, 'turret_base', 0, 0, { evolved: true, time: 0 });
            g.restore();
          });
          this.stamps.turret_head = this._bakeStamp(96, 96, (g) => {
            g.save(); g.translate(44, 48); g.scale(2.0, 2.0);
            vfx.drawSummonObject(g, 'turret_head', 0, 0, { aimAngle: 0, evolved: false, time: 0 });
            g.restore();
          });
          this.stamps.turret_head_evo = this._bakeStamp(96, 96, (g) => {
            g.save(); g.translate(42, 48); g.scale(1.9, 1.9);
            vfx.drawSummonObject(g, 'turret_head', 0, 0, { aimAngle: 0, evolved: true, time: 0 });
            g.restore();
          });
          this.stamps.hive_queen = this._bakeStamp(112, 112, (g) => {
            g.save(); g.translate(56, 62); g.scale(1.9, 1.9);
            vfx.drawSummonObject(g, 'hive', 0, 0, { bob: 0, time: 0 });
            g.restore();
          });
          this.stamps.turret_bolt = this._bakeStamp(72, 72, (g) => {
            g.save(); g.translate(36, 36); g.scale(2.1, 2.1);
            vfx.drawSummonObject(g, 'turretBolt', 0, 0, { angle: 0, radius: 10, evolved: false, time: 0 });
            g.restore();
          });
          this.stamps.turret_bolt_evo = this._bakeStamp(72, 72, (g) => {
            g.save(); g.translate(36, 36); g.scale(2.1, 2.1);
            vfx.drawSummonObject(g, 'turretBolt', 0, 0, { angle: 0, radius: 11, evolved: true, time: 0 });
            g.restore();
          });
          this.stamps.broken_heart = this._bakeStamp(72, 72, (g) => {
            g.save(); g.translate(36, 36); g.scale(1.85, 1.85);
            vfx.drawSummonObject(g, 'broken_heart', 0, 0, { scale: 1, time: 0 });
            g.restore();
          });
          this.stamps.fallen_crown = this._bakeStamp(72, 72, (g) => {
            g.save(); g.translate(36, 40); g.scale(2.0, 2.0);
            vfx.drawSummonObject(g, 'fallen_crown', 0, 0, { rot: 0, time: 0 });
            g.restore();
          });
          this.stamps.fallen_mallet = this._bakeStamp(72, 72, (g) => {
            g.save(); g.translate(36, 40); g.scale(1.9, 1.9);
            vfx.drawSummonObject(g, 'fallen_mallet', 0, 0, { rot: 0, time: 0 });
            g.restore();
          });
          this.stamps.fallen_toque = this._bakeStamp(72, 72, (g) => {
            g.save(); g.translate(36, 40); g.scale(1.9, 1.9);
            vfx.drawSummonObject(g, 'fallen_toque', 0, 0, { rot: 0, time: 0 });
            g.restore();
          });
        }
      }

      // Edge indicator icon stamps
      const edgeIcons = [
        ['edge_shrine', '⛩️', '#7aeaff'],
        ['edge_merchant', '🦡', '#58f29c'],
        ['edge_pact', '🔮', '#c084fc'],
        ['edge_chest', '🎁', '#ffd966'],
        ['edge_boss', '👑', '#ff6b7a']
      ];
      for (let i = 0; i < edgeIcons.length; i++) {
        const [k, icon, col] = edgeIcons[i];
        this.stamps[k] = this._bakeStamp(64, 64, (g) => {
          g.fillStyle = 'rgba(16, 20, 36, 0.86)';
          g.strokeStyle = col;
          g.lineWidth = 3.2;
          g.beginPath();
          g.arc(32, 32, 24, 0, TAU);
          g.fill();
          g.stroke();
          g.font = '22px sans-serif';
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.fillText(icon, 32, 33);
        });
      }
    }

    _initTextAtlas() {
      const gl = this.gl;
      const sz = this.textAtlasSize;
      this.textAtlasTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, this.textAtlasTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, sz, sz, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      this.textScratch = document.createElement('canvas');
      this.textScratch.width = 220;
      this.textScratch.height = 48;
      this.textScratchCtx = this.textScratch.getContext('2d');
    }

    _getTextGlyph(text, color, fontPx) {
      const szPx = clamp(Math.round(fontPx), 11, 28);
      const key = `${text}|${color}|${szPx}`;
      let entry = this.textCache.get(key);
      if (entry) return entry;

      const sctx = this.textScratchCtx;
      const font = `700 ${szPx}px Georgia, "Times New Roman", serif`;
      sctx.font = font;
      const m = sctx.measureText(text);
      const w = Math.min(216, Math.max(18, Math.ceil(m.width) + 12));
      const h = Math.min(46, Math.ceil(szPx * 1.45) + 8);

      if (this.textCursorX + w + 2 > this.textAtlasSize) {
        this.textCursorX = 2;
        this.textCursorY += this.textRowH + 2;
        this.textRowH = 0;
      }
      if (this.textCursorY + h + 2 > this.textAtlasSize) {
        // Atlas full -> flush current batch first so pending quads don't sample overwritten pixels!
        this._flush();
        this.textCache.clear();
        this.textCursorX = 2;
        this.textCursorY = 2;
        this.textRowH = 0;
      }

      sctx.clearRect(0, 0, w, h);
      sctx.font = font;
      sctx.textAlign = 'center';
      sctx.textBaseline = 'middle';
      sctx.lineJoin = 'round';
      sctx.lineWidth = 3.2;
      sctx.strokeStyle = 'rgba(12, 16, 28, 0.86)';
      sctx.strokeText(text, w * 0.5, h * 0.5);
      sctx.fillStyle = color || '#ffffff';
      sctx.fillText(text, w * 0.5, h * 0.5);

      const gl = this.gl;
      gl.bindTexture(gl.TEXTURE_2D, this.textAtlasTex);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, this.textCursorX, this.textCursorY, w, h, gl.RGBA, gl.UNSIGNED_BYTE, sctx.getImageData(0, 0, w, h));

      const inv = 1 / this.textAtlasSize;
      entry = {
        u0: this.textCursorX * inv,
        v0: this.textCursorY * inv,
        u1: (this.textCursorX + w) * inv,
        v1: (this.textCursorY + h) * inv,
        w, h
      };
      this.textCursorX += w + 2;
      if (h > this.textRowH) this.textRowH = h;
      this.textCache.set(key, entry);
      return entry;
    }

    _createFboPair(w, h) {
      const gl = this.gl;
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return { fbo, tex };
    }

    setQuality(q) {
      const norm = (q === 'low' || q === 'medium' || q === 'ultra') ? q : 'ultra';
      this.quality = norm;
      this.qLevel = norm === 'ultra' ? 2 : norm === 'medium' ? 1 : 0;
      this.stats.quality = norm;
      if (this.qLevel >= 2 && !this.lost && this.gl) {
        this._initPostFbos(this.viewW, this.viewH);
      }
      return this.quality;
    }

    getQuality() {
      return this.quality;
    }

    _initLightFbos(viewW, viewH) {
      const gl = this.gl;
      const lw = Math.max(64, Math.ceil((viewW || 1280) * LIGHT_SCALE));
      const lh = Math.max(64, Math.ceil((viewH || 720) * LIGHT_SCALE));
      if (this.lightFbo && lw === this.lightW && lh === this.lightH) return;
      if (this.lightFbo) { gl.deleteFramebuffer(this.lightFbo); gl.deleteTexture(this.lightTex); }
      if (this.bloomFbo) { gl.deleteFramebuffer(this.bloomFbo); gl.deleteTexture(this.bloomTex); }
      this.lightW = lw;
      this.lightH = lh;
      const L = this._createFboPair(lw, lh);
      const B = this._createFboPair(lw, lh);
      this.lightFbo = L.fbo; this.lightTex = L.tex;
      this.bloomFbo = B.fbo; this.bloomTex = B.tex;
    }

    _initPostFbos(viewW, viewH) {
      const gl = this.gl;
      const pw = Math.max(64, Math.round((viewW || 1280) * this.dpr));
      const ph = Math.max(64, Math.round((viewH || 720) * this.dpr));
      const bw = Math.max(64, Math.ceil((viewW || 1280) * 0.25));
      const bh = Math.max(64, Math.ceil((viewH || 720) * 0.25));
      if (!this.sceneFbo || pw !== this.sceneW || ph !== this.sceneH) {
        if (this.sceneFbo) { gl.deleteFramebuffer(this.sceneFbo); gl.deleteTexture(this.sceneTex); }
        this.sceneW = pw;
        this.sceneH = ph;
        const S = this._createFboPair(pw, ph);
        this.sceneFbo = S.fbo;
        this.sceneTex = S.tex;
      }
      if (!this.postBloomAFbo || bw !== this.postBloomW || bh !== this.postBloomH) {
        if (this.postBloomAFbo) { gl.deleteFramebuffer(this.postBloomAFbo); gl.deleteTexture(this.postBloomATex); }
        if (this.postBloomBFbo) { gl.deleteFramebuffer(this.postBloomBFbo); gl.deleteTexture(this.postBloomBTex); }
        this.postBloomW = bw;
        this.postBloomH = bh;
        const A = this._createFboPair(bw, bh);
        const B = this._createFboPair(bw, bh);
        this.postBloomAFbo = A.fbo; this.postBloomATex = A.tex;
        this.postBloomBFbo = B.fbo; this.postBloomBTex = B.tex;
      }
    }

    resize(viewW, viewH, dpr) {
      this.viewW = Math.max(320, Math.round(viewW || 1280));
      this.viewH = Math.max(240, Math.round(viewH || 720));
      this.dpr = clamp(dpr || 1, 1, 2);
      if (!this.lost && this.gl) {
        this._initLightFbos(this.viewW, this.viewH);
        if (this.qLevel >= 2) {
          this._initPostFbos(this.viewW, this.viewH);
        }
      }
    }

    // ------------------------------------------------------------------------
    // BATCHER PRIMITIVES
    // ------------------------------------------------------------------------
    _setBlend(mode) {
      if (this.blendMode === mode) return;
      this._flush();
      this.blendMode = mode;
      const gl = this.gl;
      if (mode === 'additive') {
        const k = this.glowDim || 1;
        gl.blendColor(k, k, k, k);
        gl.blendFunc(gl.CONSTANT_COLOR, gl.ONE);
      } else if (mode === 'multiply') {
        gl.blendFunc(gl.DST_COLOR, gl.ONE_MINUS_SRC_ALPHA);
      } else {
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      }
    }

    _setGlowDim(k) {
      this._flush();
      this.glowDim = k;
      this.blendMode = null;
      this._setBlend('normal');
    }

    _bindTarget(fbo, w, h, offX, offY) {
      this._flush();
      const gl = this.gl;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      const isFullScreen = (!fbo || (this.sceneFbo && fbo === this.sceneFbo));
      gl.viewport(
        0, 0,
        isFullScreen ? Math.round(this.viewW * this.dpr) : w,
        isFullScreen ? Math.round(this.viewH * this.dpr) : h
      );
      this.targetW = w;
      this.targetH = h;
      this.offsetX = offX;
      this.offsetY = offY;
    }

    _assignSlot(tex) {
      for (let i = 0; i < this.boundTexCount; i++) {
        if (this.boundTex[i] === tex) return i;
      }
      if (this.boundTexCount >= this.maxTexUnits) {
        this._flush();
      }
      const slot = this.boundTexCount++;
      this.boundTex[slot] = tex;
      return slot;
    }

    _flush() {
      if (this.quadCount === 0) return;
      const gl = this.gl;
      gl.useProgram(this.spriteProg);
      gl.uniform2f(this.sLoc.invHalfSize, 2 / this.targetW, 2 / this.targetH);
      gl.uniform2f(this.sLoc.offset, this.offsetX, this.offsetY);
      gl.uniform1f(this.sLoc.time, this._frameTime);
      gl.uniform1i(this.sLoc.quality, this.qLevel);
      gl.uniform2f(this.sLoc.rimDir, this._rimDir[0], this._rimDir[1]);
      gl.uniform4f(this.sLoc.rimColor, this._rimColor[0], this._rimColor[1], this._rimColor[2], this._rimColor[3]);

      const fallback = this.stamps.white;
      for (let i = 0; i < this.maxTexUnits; i++) {
        gl.activeTexture(gl.TEXTURE0 + i);
        gl.bindTexture(gl.TEXTURE_2D, i < this.boundTexCount ? this.boundTex[i] : fallback);
      }

      gl.bindVertexArray(this.spriteVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.spriteVbo);
      const countFloats = this.quadCount * VERTS_PER_QUAD * FLOATS_PER_VERT;
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.vertData.subarray(0, countFloats));
      gl.drawElements(gl.TRIANGLES, this.quadCount * INDICES_PER_QUAD, gl.UNSIGNED_SHORT, 0);

      this.stats.drawCalls++;
      this.stats.quads += this.quadCount;
      this.quadCount = 0;
      this.boundTexCount = 0;
    }

    _pushQuadRaw(x0, y0, x1, y1, x2, y2, x3, y3, u0, v0, u1, v1, r, g, b, a, slot, fxParam, mode) {
      if (this.quadCount >= MAX_QUADS) this._flush();
      const d = this.vertData;
      let o = this.quadCount * 44;
      // v0 (TL)
      d[o++] = x0; d[o++] = y0; d[o++] = u0; d[o++] = v0; d[o++] = r; d[o++] = g; d[o++] = b; d[o++] = a; d[o++] = slot; d[o++] = fxParam; d[o++] = mode;
      // v1 (TR)
      d[o++] = x1; d[o++] = y1; d[o++] = u1; d[o++] = v0; d[o++] = r; d[o++] = g; d[o++] = b; d[o++] = a; d[o++] = slot; d[o++] = fxParam; d[o++] = mode;
      // v2 (BL)
      d[o++] = x2; d[o++] = y2; d[o++] = u0; d[o++] = v1; d[o++] = r; d[o++] = g; d[o++] = b; d[o++] = a; d[o++] = slot; d[o++] = fxParam; d[o++] = mode;
      // v3 (BR)
      d[o++] = x3; d[o++] = y3; d[o++] = u1; d[o++] = v1; d[o++] = r; d[o++] = g; d[o++] = b; d[o++] = a; d[o++] = slot; d[o++] = fxParam; d[o++] = mode;
      this.quadCount++;
    }

    _drawTexRect(tex, cx, cy, w, h, anchorY, rot, flipX, r, g, b, a, flash, u0, v0, u1, v1, mode) {
      if (a <= 0.003 || !tex) return;
      const slot = this._assignSlot(tex);
      const lx0 = -w * 0.5;
      const lx1 = w * 0.5;
      const ly0 = -h * anchorY;
      const ly1 = h * (1 - anchorY);
      const su0 = flipX ? u1 : u0;
      const su1 = flipX ? u0 : u1;
      const md = mode || 0;

      if (!rot) {
        this._pushQuadRaw(
          cx + lx0, cy + ly0, cx + lx1, cy + ly0,
          cx + lx0, cy + ly1, cx + lx1, cy + ly1,
          su0, v0, su1, v1, r, g, b, a, slot, flash || 0, md
        );
      } else {
        const c = Math.cos(rot);
        const s = Math.sin(rot);
        this._pushQuadRaw(
          cx + lx0 * c - ly0 * s, cy + lx0 * s + ly0 * c,
          cx + lx1 * c - ly0 * s, cy + lx1 * s + ly0 * c,
          cx + lx0 * c - ly1 * s, cy + lx0 * s + ly1 * c,
          cx + lx1 * c - ly1 * s, cy + lx1 * s + ly1 * c,
          su0, v0, su1, v1, r, g, b, a, slot, flash || 0, md
        );
      }
    }

    // Vertex Wind-Shear Quad: bottom pinned solidly to ground, top canopy sways smoothly with Ghibli wind wave!
    _drawTexRectShear(tex, cx, cy, w, h, anchorY, shearX, topLiftY, flipX, r, g, b, a, flash, mode) {
      if (a <= 0.003 || !tex) return;
      const slot = this._assignSlot(tex);
      const lx0 = -w * 0.5;
      const lx1 = w * 0.5;
      const ly0 = -h * anchorY;
      const ly1 = h * (1 - anchorY);
      const su0 = flipX ? 1 : 0;
      const su1 = flipX ? 0 : 1;
      this._pushQuadRaw(
        cx + lx0 + shearX, cy + ly0 + topLiftY,
        cx + lx1 + shearX, cy + ly0 + topLiftY,
        cx + lx0, cy + ly1,
        cx + lx1, cy + ly1,
        su0, 0, su1, 1, r, g, b, a, slot, flash || 0, mode || 1
      );
    }

    _drawGlow(cx, cy, radius, colorStr, alpha) {
      if (alpha <= 0.004 || radius <= 1) return;
      const rgb = getColorRGB(colorStr);
      this._setBlend('additive');
      this._drawTexRect(this.stamps.glow, cx, cy, radius * 2, radius * 2, 0.5, 0, false, rgb[0], rgb[1], rgb[2], alpha, 0, 0, 0, 1, 1);
    }

    _queueGlow(cx, cy, radius, colorStr, alpha) {
      if (alpha <= 0.004 || radius <= 1) return;
      this._deferredGlows.push(cx, cy, radius, colorStr, alpha);
    }

    _flushDeferredGlows() {
      const q = this._deferredGlows;
      if (q.length === 0) return;
      this._setBlend('additive');
      for (let i = 0; i < q.length; i += 5) {
        const rgb = getColorRGB(q[i + 3]);
        const r = q[i + 2];
        this._drawTexRect(this.stamps.glow, q[i], q[i + 1], r * 2, r * 2, 0.5, 0, false, rgb[0], rgb[1], rgb[2], q[i + 4], 0, 0, 0, 1, 1);
      }
      q.length = 0;
    }

    _drawShadow(cx, cy, rx, ry, alpha) {
      if (alpha <= 0.004 || rx <= 1 || ry <= 1) return;
      this._setBlend('normal');
      this._drawTexRect(this.stamps.shadow, cx, cy, rx * 2, ry * 2, 0.5, 0, false, 1, 1, 1, alpha, 0, 0, 0, 1, 1);
    }

    // Medium & Ultra: directional sun-angled soft ground cast shadow shifting across the day cycle!
    _drawCastShadow(cx, cy, rx, ry, alpha, heightFactor) {
      if (this.qLevel < 1 || alpha <= 0.004) return;
      const ss = this._sunShadow;
      const hf = heightFactor || 1.0;
      const ox = ss.dx * hf;
      const oy = ss.dy * hf;
      const crx = rx * (0.85 + 0.35 * ss.stretch);
      const cry = ry * 0.92;
      const a = alpha * ss.alpha * (this.qLevel >= 2 ? 1.15 : 0.92);
      if (a <= 0.004) return;
      this._setBlend('normal');
      this._drawTexRect(this.stamps.shadow, cx + ox, cy + oy, crx * 2, cry * 2, 0.5, ss.rot, false, 0.85, 0.90, 1.0, a, 0, 0, 0, 1, 1);
    }

    _drawCircleSDF(cx, cy, rx, ry, r, g, b, a, innerR, additive) {
      if (a <= 0.003 || rx <= 0.5 || ry <= 0.5) return;
      this._setBlend(additive ? 'additive' : 'normal');
      this._pushQuadRaw(
        cx - rx, cy - ry, cx + rx, cy - ry,
        cx - rx, cy + ry, cx + rx, cy + ry,
        -1, -1, 1, 1, r, g, b, a, 0, innerR, 2
      );
    }

    _drawShaderQuad(cx, cy, rx, ry, r, g, b, a, fxParam, mode, additive) {
      if (a <= 0.003 || rx <= 0.5 || ry <= 0.5) return;
      this._setBlend(additive ? 'additive' : 'normal');
      this._pushQuadRaw(
        cx - rx, cy - ry, cx + rx, cy - ry,
        cx - rx, cy + ry, cx + rx, cy + ry,
        -1, -1, 1, 1, r, g, b, a, 0, fxParam, mode
      );
    }

    _drawPrismaticBeamQuad(x1, y1, x2, y2, width, r, g, b, a) {
      const dx = x2 - x1;
      const dy = y2 - y1;
      const len = Math.hypot(dx, dy);
      if (len < 0.5 || a <= 0.003) return;
      this._setBlend('normal');
      const nx = (-dy / len) * (width * 0.5);
      const ny = (dx / len) * (width * 0.5);
      this._pushQuadRaw(
        x1 + nx, y1 + ny, x2 + nx, y2 + ny,
        x1 - nx, y1 - ny, x2 - nx, y2 - ny,
        0, -1, 1, 1, r, g, b, a, 0, 0, 7
      );
    }

    _drawLineQuad(x1, y1, x2, y2, width, r, g, b, a, additive) {
      const dx = x2 - x1;
      const dy = y2 - y1;
      const len = Math.hypot(dx, dy);
      if (len < 0.5 || a <= 0.003) return;
      this._setBlend(additive ? 'additive' : 'normal');
      const slot = this._assignSlot(this.stamps.white);
      const nx = (-dy / len) * (width * 0.5);
      const ny = (dx / len) * (width * 0.5);
      this._pushQuadRaw(
        x1 + nx, y1 + ny, x2 + nx, y2 + ny,
        x1 - nx, y1 - ny, x2 - nx, y2 - ny,
        0, 0, 1, 1, r, g, b, a, slot, 0, 0
      );
    }

    _drawRibbon(trail, headX, headY, width, colorOuter, colorInner, alpha) {
      if (!trail || trail.length === 0) return;
      const oRgb = getColorRGB(colorOuter);
      const iRgb = getColorRGB(colorInner);
      const n = trail.length;
      for (let i = 0; i < n; i++) {
        const p0 = trail[i];
        const p1 = i + 1 < n ? trail[i + 1] : { x: headX, y: headY };
        const frac = (i + 1) / (n + 1);
        const w = width * frac;
        this._drawLineQuad(p0.x, p0.y, p1.x, p1.y, w * 1.45, oRgb[0], oRgb[1], oRgb[2], alpha * frac * 0.42, true);
        this._drawLineQuad(p0.x, p0.y, p1.x, p1.y, w * 0.55, iRgb[0], iRgb[1], iRgb[2], alpha * frac * 0.78, true);
      }
    }

    _drawEnergyLine(x1, y1, x2, y2, width, r, g, b, a) {
      const dx = x2 - x1;
      const dy = y2 - y1;
      const len = Math.hypot(dx, dy);
      if (len < 0.5 || a <= 0.003) return;
      this._setBlend('additive');
      const nx = (-dy / len) * (width * 0.5);
      const ny = (dx / len) * (width * 0.5);
      this._pushQuadRaw(
        x1 + nx, y1 + ny, x2 + nx, y2 + ny,
        x1 - nx, y1 - ny, x2 - nx, y2 - ny,
        0, -1, 1, 1, r, g, b, a, 0, 0, 8
      );
    }

    // Soft feathered tapered arc swoosh (zero-allocation, smooth per-vertex alpha fade along sweep!)
    _drawArcSwoosh(cx, cy, radius, halfWidth, aStart, aEnd, r, g, b, alpha, additive) {
      const span = aEnd - aStart;
      const absSpan = Math.abs(span);
      if (absSpan < 0.04 || alpha <= 0.004 || radius <= 2 || halfWidth <= 0.5) return;
      this._setBlend(additive ? 'additive' : 'normal');
      const segs = clamp(Math.ceil(absSpan * 7), 4, 24);
      let prevCos = Math.cos(aStart);
      let prevSin = Math.sin(aStart);
      let prevHw = halfWidth * 0.14;
      let prevA = 0;
      const d = this.vertData;
      for (let s = 1; s <= segs; s++) {
        const t = s / segs;
        const ang = aStart + span * t;
        const c = Math.cos(ang);
        const sn = Math.sin(ang);
        const widthProfile = Math.sin(Math.pow(t, 0.65) * Math.PI * 0.88);
        const hw = halfWidth * (0.14 + 0.86 * widthProfile);
        const curA = alpha * Math.pow(t, 1.35) * (s === segs ? 0.82 : 1.0);
        if (prevA > 0.002 || curA > 0.002) {
          if (this.quadCount >= MAX_QUADS) this._flush();
          const rOut0 = radius + prevHw;
          const rIn0 = Math.max(2, radius - prevHw);
          const rOut1 = radius + hw;
          const rIn1 = Math.max(2, radius - hw);
          let o = this.quadCount * 44;
          // v0 (prev outer)
          d[o++] = cx + prevCos * rOut0; d[o++] = cy + prevSin * rOut0; d[o++] = 0; d[o++] = -1;
          d[o++] = r; d[o++] = g; d[o++] = b; d[o++] = prevA; d[o++] = 0; d[o++] = 0; d[o++] = 8;
          // v1 (cur outer)
          d[o++] = cx + c * rOut1; d[o++] = cy + sn * rOut1; d[o++] = 1; d[o++] = -1;
          d[o++] = r; d[o++] = g; d[o++] = b; d[o++] = curA; d[o++] = 0; d[o++] = 0; d[o++] = 8;
          // v2 (prev inner)
          d[o++] = cx + prevCos * rIn0; d[o++] = cy + prevSin * rIn0; d[o++] = 0; d[o++] = 1;
          d[o++] = r; d[o++] = g; d[o++] = b; d[o++] = prevA; d[o++] = 0; d[o++] = 0; d[o++] = 8;
          // v3 (cur inner)
          d[o++] = cx + c * rIn1; d[o++] = cy + sn * rIn1; d[o++] = 1; d[o++] = 1;
          d[o++] = r; d[o++] = g; d[o++] = b; d[o++] = curA; d[o++] = 0; d[o++] = 0; d[o++] = 8;
          this.quadCount++;
        }
        prevCos = c;
        prevSin = sn;
        prevHw = hw;
        prevA = curA;
      }
    }

    _drawJaggedBolt(x1, y1, x2, y2, width, r, g, b, a, seed, forked) {
      const dx = x2 - x1;
      const dy = y2 - y1;
      const len = Math.hypot(dx, dy);
      if (len < 2 || a <= 0.01) return;
      const nx = -dy / len;
      const ny = dx / len;
      const segs = len > 110 ? 5 : 4;
      const amp = Math.min(26, Math.max(7, len * 0.14));
      const tAnim = Math.floor((this._frameTime || 0) * 24) * 1.73 + (seed || 0);
      let px = x1;
      let py = y1;
      for (let k = 1; k <= segs; k++) {
        const t = k / segs;
        let tx = x1 + dx * t;
        let ty = y1 + dy * t;
        if (k < segs) {
          const jitter = (Math.sin(tAnim + k * 5.17) * 0.72 + Math.cos(tAnim * 1.6 + k * 9.31) * 0.42) * amp * Math.sin(t * Math.PI);
          tx += nx * jitter;
          ty += ny * jitter;
        }
        this._drawEnergyLine(px, py, tx, ty, width * 1.9, r, g, b, a * 0.96);
        if (forked && len > 65 && (k === 2 || (segs >= 5 && k === 3))) {
          const side = ((k + Math.floor(seed || 0)) & 1) ? 1 : -1;
          const fLen = len * (0.20 + 0.08 * Math.abs(Math.sin(tAnim + k * 3.1)));
          const fAng = Math.atan2(dy, dx) + side * (0.58 + 0.25 * Math.sin(tAnim + k));
          const mx = tx + Math.cos(fAng) * fLen * 0.55;
          const my = ty + Math.sin(fAng) * fLen * 0.55;
          const ex = mx + Math.cos(fAng + side * 0.35) * fLen * 0.55;
          const ey = my + Math.sin(fAng + side * 0.35) * fLen * 0.55;
          this._drawEnergyLine(tx, ty, mx, my, width * 1.05, r, g, b, a * 0.80);
          this._drawEnergyLine(mx, my, ex, ey, width * 0.72, r, g, b, a * 0.58);
        }
        px = tx;
        py = ty;
      }
    }

    // Update per-frame sun rim light & cast shadow vector based on dayProgress & biome
    _computeDayLighting(dayProgress, biome, bossActive) {
      const dp = clamp(dayProgress || 0, 0, 1);
      // Sun arcs smoothly from top-left (-0.75, -0.66) -> high noon (0, -1) -> golden sunset right (+0.78, -0.62) -> moonlit night
      const sunAngle = -2.42 + dp * 1.85;
      const sx = Math.cos(sunAngle);
      const sy = Math.min(-0.35, Math.sin(sunAngle));
      const sl = Math.hypot(sx, sy) || 1;
      this._rimDir[0] = sx / sl;
      this._rimDir[1] = sy / sl;

      const golden = clamp((dp - 0.34) / 0.22, 0, 1) * clamp((0.78 - dp) / 0.20, 0, 1);
      const night = clamp((dp - 0.66) / 0.26, 0, 1);

      let rr = 1.0, rg = 0.96, rb = 0.78, ra = 0.23;
      if (biome === 'crystal') {
        rr = 0.48; rg = 0.96; rb = 1.0; ra = 0.27;
      } else if (biome === 'frost') {
        rr = 0.80; rg = 0.94; rb = 1.0; ra = 0.24;
      } else if (biome === 'sky') {
        rr = 1.0; rg = 0.90; rb = 0.62; ra = 0.28;
      } else if (biome === 'autumn') {
        rr = 1.0; rg = 0.80; rb = 0.46; ra = 0.26;
      } else {
        // Meadow: crisp warm morning -> rich golden sunset -> cool silvery moonlight
        rr = 1.0 + golden * 0.04 - night * 0.30;
        rg = 0.95 - golden * 0.14 - night * 0.08;
        rb = 0.74 - golden * 0.28 + night * 0.26;
        ra = 0.21 + golden * 0.08 - night * 0.03;
      }
      if (bossActive) ra += 0.04;
      if (this.qLevel >= 2) ra *= 1.12;
      this._rimColor[0] = clamp(rr, 0, 1.12);
      this._rimColor[1] = clamp(rg, 0, 1.12);
      this._rimColor[2] = clamp(rb, 0, 1.12);
      this._rimColor[3] = clamp(ra, 0, 0.42);

      // Cast shadow points opposite sun X, gently downward in 3/4 top-down view
      const shLen = 14 + Math.abs(sx) * 18;
      this._sunShadow.dx = -sx * shLen;
      this._sunShadow.dy = 4 + (1 - Math.abs(sx)) * 6;
      this._sunShadow.stretch = 0.85 + Math.abs(sx) * 0.65;
      this._sunShadow.rot = Math.atan2(this._sunShadow.dy, this._sunShadow.dx) * 0.28;
      this._sunShadow.alpha = (1 - night * 0.55) * (biome === 'crystal' ? 0.42 : 0.68);
    }

    // ------------------------------------------------------------------------
    // TERRAIN / BIOME FULLSCREEN SHADER PASS (1 DRAW CALL!)
    // ------------------------------------------------------------------------
    _drawTerrainPass(bgImg, subImg, biomeId, passMode, camX, camY, W, H, time, cellCount, mergeCount, dayProgress, wLightCount) {
      this._flush();
      const gl = this.gl;
      gl.useProgram(this.terrainProg);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this._worldFbo);
      gl.viewport(0, 0, Math.round(W * this.dpr), Math.round(H * this.dpr));
      if (passMode === 2) {
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      } else {
        gl.disable(gl.BLEND);
      }

      const bgTex = this._getImgTex(bgImg, true);
      const subTex = this._getImgTex(subImg, true);
      const tileW = isImageReady(bgImg) ? Math.max(280, Math.round(bgImg.naturalWidth * 0.70)) : 512;
      const tileH = isImageReady(bgImg) ? Math.max(280, Math.round(bgImg.naturalHeight * 0.70)) : 512;

      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, bgTex);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, subTex);
      gl.uniform1i(this.tLoc.bgTex, 0);
      gl.uniform1i(this.tLoc.subTex, 1);
      gl.uniform2f(this.tLoc.camPos, camX, camY);
      gl.uniform2f(this.tLoc.viewSize, W, H);
      gl.uniform2f(this.tLoc.tileSize, tileW, tileH);
      gl.uniform1f(this.tLoc.time, time);
      gl.uniform1i(this.tLoc.biome, biomeId);
      gl.uniform1i(this.tLoc.pass, passMode);
      gl.uniform1i(this.tLoc.cellCount, cellCount);
      if (cellCount > 0) gl.uniform4fv(this.tLoc.cells, this._cellsBuf);
      gl.uniform1i(this.tLoc.mergeCount, mergeCount);
      if (mergeCount > 0) gl.uniform4fv(this.tLoc.merges, this._mergesBuf);
      gl.uniform1i(this.tLoc.quality, this.qLevel);
      gl.uniform1f(this.tLoc.dayProgress, dayProgress || 0);
      const wlc = wLightCount || 0;
      gl.uniform1i(this.tLoc.wLightCount, wlc);
      if (wlc > 0) {
        gl.uniform4fv(this.tLoc.wLightPos, this._wLightPosBuf);
        gl.uniform3fv(this.tLoc.wLightCol, this._wLightColBuf);
      }

      gl.bindVertexArray(this.fsVao);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.bindVertexArray(null);
      if (passMode !== 2) gl.enable(gl.BLEND);
      this.blendMode = 'normal';
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      this.stats.drawCalls++;
    }

    // ------------------------------------------------------------------------
    // ULTRA CINEMATIC POST-PROCESSING PASS (2-pass Gaussian Bloom + Shockwaves + Color Grading)
    // ------------------------------------------------------------------------
    _renderPostProcess(W, H, time, dayProgress, bossActive, frostFreeze, lowHp, waveCount) {
      this._flush();
      const gl = this.gl;
      const bw = this.postBloomW;
      const bh = this.postBloomH;
      gl.disable(gl.BLEND);

      // 1. Extract bright spells/lights + Horizontal Gaussian Blur -> postBloomAFbo
      gl.useProgram(this.postBloomProg);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.postBloomAFbo);
      gl.viewport(0, 0, bw, bh);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.sceneTex);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.bloomTex || this.stamps.white);
      gl.uniform1i(this.pbLoc.tex, 0);
      gl.uniform1i(this.pbLoc.auxTex, 1);
      gl.uniform2f(this.pbLoc.texel, 1 / bw, 1 / bh);
      gl.uniform1i(this.pbLoc.pass, 0);
      gl.bindVertexArray(this.fsVao);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      this.stats.drawCalls++;

      // 2. Vertical Gaussian Blur -> postBloomBFbo
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.postBloomBFbo);
      gl.viewport(0, 0, bw, bh);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.postBloomATex);
      gl.uniform1i(this.pbLoc.pass, 1);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      this.stats.drawCalls++;

      // 3. Final Composite to Main Screen (Shockwave UV Refraction + Bloom + Ghibli Color Grading + Vignette)
      const reducedFx = !!(global && global.__LISEK_REDUCED_FX__);
      gl.useProgram(this.postFinalProg);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, Math.round(W * this.dpr), Math.round(H * this.dpr));
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.sceneTex);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.postBloomBTex);
      gl.uniform1i(this.pfLoc.sceneTex, 0);
      gl.uniform1i(this.pfLoc.bloomTex, 1);
      gl.uniform1f(this.pfLoc.time, time);
      gl.uniform1f(this.pfLoc.aspect, W / Math.max(1, H));
      gl.uniform1f(this.pfLoc.dayProgress, dayProgress || 0);
      gl.uniform1f(this.pfLoc.bossActive, bossActive ? 1.0 : 0.0);
      gl.uniform1f(this.pfLoc.frostFreeze, frostFreeze || 0);
      gl.uniform1f(this.pfLoc.lowHp, reducedFx ? (lowHp || 0) * 0.4 : (lowHp || 0));
      gl.uniform1f(this.pfLoc.bloomScale, reducedFx ? 0.10 : 0.28);
      const effWaves = reducedFx ? 0 : (waveCount || 0);
      gl.uniform1i(this.pfLoc.waveCount, effWaves);
      if (effWaves > 0) gl.uniform4fv(this.pfLoc.waves, this._wavesBuf);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.bindVertexArray(null);
      gl.enable(gl.BLEND);
      this.blendMode = 'normal';
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      this.stats.drawCalls++;
    }

    // Batched dashed elliptical ring helper (for sanctuary camp, pact altar, runestone & shrine halos!)
    _drawDashedEllipseGL(cx, cy, rx, ry, segs, dashFrac, rot, width, r, g, b, a, additive) {
      if (a <= 0.004 || segs <= 0) return;
      const step = TAU / segs;
      const arcLen = step * clamp(dashFrac || 0.52, 0.1, 0.92);
      for (let i = 0; i < segs; i++) {
        const a0 = rot + i * step;
        const a1 = a0 + arcLen;
        const x0 = cx + Math.cos(a0) * rx;
        const y0 = cy + Math.sin(a0) * ry;
        const x1 = cx + Math.cos(a1) * rx;
        const y1 = cy + Math.sin(a1) * ry;
        this._drawLineQuad(x0, y0, x1, y1, width, r, g, b, a, additive);
      }
    }

    // 3-slice (9-slice along bridge axis) renderer: keeps end pillars crisp while tiling the middle deck!
    _drawSlicedBridgeGL(tex, it, litMode) {
      const img = it.img;
      const iw = img.naturalWidth || 1;
      const ih = img.naturalHeight || 1;
      const w = it.w;
      const h = it.h;
      const rot = it.rot || 0;
      const alpha = it.alpha !== undefined ? it.alpha : 1;
      const flipX = !!it.flipX;
      const vTop = it.sliceV[0];
      const vBot = it.sliceV[1];
      const natH = w * (ih / iw);
      const capTop = Math.min(h * 0.36, natH * vTop);
      const capBot = Math.min(h * 0.36, natH * (1 - vBot));
      const midTotal = Math.max(0, h - capTop - capBot);
      const tileNatH = Math.max(16, natH * (vBot - vTop));
      const nTiles = midTotal > 2 ? Math.max(1, Math.round(midTotal / tileNatH)) : 0;
      const segH = nTiles > 0 ? (midTotal / nTiles) : 0;
      // Local +Y vector in world space when rotated by rot
      const axX = -Math.sin(rot);
      const axY = Math.cos(rot);
      const drawSlice = (localY, sh, v0, v1) => {
        const px = it.x + axX * localY;
        const py = it.y + axY * localY;
        this._drawTexRect(tex, px, py, w, sh, 0.5, rot, flipX, 1, 1, 1, alpha, 0, 0, v0, 1, v1, litMode);
      };
      // Top cap (tiny 1px inward overlap avoids hairline seams on rotated bridges)
      drawSlice(-h * 0.5 + capTop * 0.5, capTop + 1.0, 0, vTop);
      // Tiled middle deck
      for (let k = 0; k < nTiles; k++) {
        const ly = -h * 0.5 + capTop + (k + 0.5) * segH;
        drawSlice(ly, segH + 1.2, vTop, vBot);
      }
      // Bottom cap
      drawSlice(h * 0.5 - capBot * 0.5, capBot + 1.0, vBot, 1);
    }

    // ------------------------------------------------------------------------
    // HUB PREVIEW RENDER
    // ------------------------------------------------------------------------
    renderHub(assets, time, W, H) {
      if (this.lost) {
        if (this.gl && !this.gl.isContextLost()) this._onContextRestored();
        if (this.lost) return;
      }
      this.stats.drawCalls = 0;
      this.stats.quads = 0;
      this._frameTime = time;
      this._frameDayProgress = 0.16;
      this._worldFbo = null;
      const hubBiome = this.qLevel >= 1 ? 0 : 1; // Medium/Ultra: live meandering river & dappled sunlight behind HUB!
      this._drawTerrainPass(assets.bg_meadow, assets.arch_water_meadow, hubBiome, 0, time * 18, time * 8, W, H, time, 0, 0, 0.16, 0);
      if (this.qLevel >= 1) {
        // Gentle floating fairytale fireflies in HUB preview
        this._bindTarget(null, W, H, 0, 0);
        const count = this.qLevel >= 2 ? 26 : 14;
        for (let i = 0; i < count; i++) {
          const px = mod(i * 197.3 + time * (10 + (i % 5) * 4) + Math.sin(time * 0.9 + i) * 28, W + 60) - 30;
          const py = mod(i * 131.7 - time * (6 + (i % 4) * 3) + Math.cos(time * 1.1 + i * 1.7) * 20, H + 60) - 30;
          const tw = 0.35 + 0.65 * Math.abs(Math.sin(time * 2.2 + i * 1.9));
          const rad = (i % 3 === 0 ? 5.2 : 3.2) * (this.qLevel >= 2 ? 1.2 : 1.0);
          this._drawCircleSDF(px, py, rad, rad, 1.0, 0.92, 0.56, 0.52 * tw, -1.8, true);
        }
        this._flush();
      }
    }

    // ------------------------------------------------------------------------
    // FULL GAMEPLAY FRAME RENDER (WEBGL2)
    // ------------------------------------------------------------------------
    renderFrame(engine, vfx, scene) {
      if (this.lost) {
        if (this.gl && !this.gl.isContextLost()) this._onContextRestored();
        if (this.lost) return;
      }
      const gl = this.gl;
      this.stats.drawCalls = 0;
      this.stats.quads = 0;

      const { W, H, r, biome, dayProgress, bossActive, bgImg, camX, camY, time,
              lights, groundProps, ySorted, worldLeft, worldRight, worldTop, worldBottom } = scene;
      const A = engine.assets;
      const layout = vfx.getBiomeLayoutApi ? vfx.getBiomeLayoutApi() : null;
      const helpers = vfx.getInternalRenderHelpers ? vfx.getInternalRenderHelpers() : null;
      const PROP_SPECS = helpers ? helpers.PROP_SPECS : {};
      // --- JASNOŚĆ ZAKLĘĆ (stroić tutaj): pełna do 2:30, od 5:00 minimalna ---
      const fxT = clamp(((r.elapsed || 0) - 150) / 150, 0, 1);
      if (vfx.setFxDim) vfx.setFxDim(1 - 0.4 * fxT);   // wszystkie zaklęcia do 60%
      const glowDim = 1 - 0.45 * fxT;                  // poświaty dodatkowo do 55%
      const spellAlpha = helpers ? helpers.getSpellOpacity() : 1.0;
      const qL = this.qLevel;

      this._frameTime = time;
      this._frameDayProgress = dayProgress || 0;
      this._computeDayLighting(dayProgress, biome, bossActive);

      if (qL >= 2 && (!this.sceneFbo || !this.postBloomAFbo || !this.postBloomBFbo)) {
        this._initPostFbos(W, H);
      }
      const usePost = qL >= 2 && !!(this.sceneFbo && this.postBloomAFbo && this.postBloomBFbo);
      this._worldFbo = usePost ? this.sceneFbo : null;

      const biomeId = biome === 'meadow' ? 0 : biome === 'autumn' ? 1 : biome === 'crystal' ? 2 : biome === 'frost' ? 3 : 4;
      const subImg = biome === 'frost' ? A.arch_abyss_frost : A.arch_water_meadow;

      // Collect ground architecture early so bridge lights can also reflect in Meadow water!
      this._groundItems.length = 0;
      if (layout) {
        layout.collectBiomeGroundItems(biome, camX, camY, W, H, A, this._groundItems, lights, time);
      }

      // Pack up to 6 (Medium) or 12 (Ultra) brightest visible dynamic lights for GPU water & crystal floor reflections!
      let wLightCount = 0;
      if (qL >= 1 && (biomeId === 0 || (biomeId === 2 && qL >= 2))) {
        const maxWL = qL >= 2 ? 12 : 6;
        const pushWL = (lx, ly, lr, colStr, lint) => {
          if (wLightCount >= maxWL) return;
          if (lx + lr < worldLeft || lx - lr > worldRight || ly + lr < worldTop || ly - lr > worldBottom) return;
          const rgb = getColorRGB(colStr || '#ffe494');
          const po = wLightCount * 4;
          const co = wLightCount * 3;
          this._wLightPosBuf[po] = lx;
          this._wLightPosBuf[po + 1] = ly;
          this._wLightPosBuf[po + 2] = lr;
          this._wLightPosBuf[po + 3] = lint;
          this._wLightColBuf[co] = rgb[0];
          this._wLightColBuf[co + 1] = rgb[1];
          this._wLightColBuf[co + 2] = rgb[2];
          wLightCount++;
        };
        // Prioritize player, active firepools, starfalls, fireflies, lanterns & scene lights
        if (lights.length > 0) {
          pushWL(lights[0].x, lights[0].y, lights[0].r || 185, lights[0].color, lights[0].intensity || 1.0);
        }
        for (let i = 0; i < r.firePools.length && wLightCount < maxWL; i++) {
          const fp = r.firePools[i];
          pushWL(fp.x, fp.y, fp.radius * 1.4, fp.evolved ? '#ff6452' : '#ff943d', 0.95);
        }
        if (r._currentFireflyOrbs && r.weapons.fireflies > 0) {
          const fc = r.evolutions.fireflies ? '#ffb84d' : '#ffe066';
          for (let i = 0; i < r._currentFireflyOrbs.length && wLightCount < maxWL; i++) {
            const o = r._currentFireflyOrbs[i];
            pushWL(o.x, o.y, 110, fc, 0.85);
          }
        }
        for (let i = 0; i < r.playerProjectiles.length && wLightCount < maxWL; i++) {
          const pr = r.playerProjectiles[i];
          if (pr.kind === 'lantern' || pr.kind === 'comet') {
            pushWL(pr.x, pr.y, 125, '#ff9848', 0.95);
          }
        }
        for (let i = 1; i < lights.length && wLightCount < maxWL; i++) {
          const l = lights[i];
          pushWL(l.x, l.y, l.r || 130, l.color, l.intensity || 0.85);
        }
      }

      // Populate visible cells/merges uniforms for Crystal (2) & Sky (4)
      let cellCount = 0;
      let mergeCount = 0;
      if (layout && biomeId === 2) {
        const cMinX = Math.floor((camX - W * 0.5 - 420) / layout.CRYSTAL_CELL);
        const cMaxX = Math.ceil((camX + W * 0.5 + 420) / layout.CRYSTAL_CELL);
        const cMinY = Math.floor((camY - H * 0.5 - 420) / layout.CRYSTAL_CELL);
        const cMaxY = Math.ceil((camY + H * 0.5 + 420) / layout.CRYSTAL_CELL);
        for (let cy = cMinY; cy <= cMaxY && cellCount < 24; cy++) {
          for (let cx = cMinX; cx <= cMaxX && cellCount < 24; cx++) {
            const c = layout.getCrystalCell(cx, cy);
            const o = cellCount * 4;
            this._cellsBuf[o] = c.ox; this._cellsBuf[o + 1] = c.oy;
            this._cellsBuf[o + 2] = c.hall; this._cellsBuf[o + 3] = c.oct;
            cellCount++;
            for (let h = 0; h < 2 && mergeCount < 24; h++) {
              const horiz = h === 0;
              if (layout.getCrystalEdge(cx, cy, horiz) === 'merge') {
                const c2 = horiz ? layout.getCrystalCell(cx, cy + 1) : layout.getCrystalCell(cx + 1, cy);
                const mo = mergeCount * 4;
                this._mergesBuf[mo] = c.ox; this._mergesBuf[mo + 1] = c.oy;
                this._mergesBuf[mo + 2] = c2.ox; this._mergesBuf[mo + 3] = c2.oy;
                mergeCount++;
              }
            }
          }
        }
      } else if (layout && biomeId === 4) {
        const cMinX = Math.floor((camX - W * 0.5 - 440) / layout.SKY_CELL);
        const cMaxX = Math.ceil((camX + W * 0.5 + 440) / layout.SKY_CELL);
        const cMinY = Math.floor((camY - H * 0.5 - 440) / layout.SKY_CELL);
        const cMaxY = Math.ceil((camY + H * 0.5 + 440) / layout.SKY_CELL);
        for (let cy = cMinY; cy <= cMaxY && cellCount < 24; cy++) {
          for (let cx = cMinX; cx <= cMaxX && cellCount < 24; cx++) {
            const c = layout.getSkyCell(cx, cy);
            const o = cellCount * 4;
            this._cellsBuf[o] = c.ox; this._cellsBuf[o + 1] = c.oy;
            this._cellsBuf[o + 2] = c.rad; this._cellsBuf[o + 3] = 0;
            cellCount++;
          }
        }
      }

      // ---- PASS 1: TERRAIN + BIOME SURFACE SHADER ----
      if (biomeId === 4) {
        // Sky Pass 1a: Twilight void + nebula + stars
        this._drawTerrainPass(bgImg, subImg, 4, 1, camX, camY, W, H, time, cellCount, 0, dayProgress, 0);
        // Sky Pass 1b: Painted Studio Ghibli clouds drifting beneath floating islands!
        this._bindTarget(this._worldFbo, W, H, W * 0.5 - camX, H * 0.5 - camY);
        const cloudImg = A.arch_cloud_sky;
        if (isImageReady(cloudImg) && layout) {
          const cloudTex = this._getImgTex(cloudImg, false);
          const aspect = cloudImg.naturalHeight / Math.max(1, cloudImg.naturalWidth);
          const cMinX = Math.floor((camX - W * 0.5 - 440) / layout.SKY_CELL) - 1;
          const cMaxX = Math.ceil((camX + W * 0.5 + 440) / layout.SKY_CELL) + 1;
          const cMinY = Math.floor((camY - H * 0.5 - 440) / layout.SKY_CELL) - 1;
          const cMaxY = Math.ceil((camY + H * 0.5 + 440) / layout.SKY_CELL) + 1;
          this._setBlend('normal');
          for (let cy = cMinY; cy <= cMaxY; cy++) {
            for (let cx = cMinX; cx <= cMaxX; cx++) {
              const ox = cx * layout.SKY_CELL;
              const oy = cy * layout.SKY_CELL;
              for (let k = 0; k < 3; k++) {
                const drift = mod(time * 9 + k * 165 + cx * 60, 330) - 165;
                const clx = ox + (k - 1) * 340 + drift + (camX - ox) * 0.28;
                const cly = oy + ((k & 1) ? 310 : -310) + (camY - oy) * 0.28;
                const cw = 290;
                this._drawTexRect(cloudTex, clx, cly, cw, cw * aspect, 0.5, 0, ((cx + cy + k) & 1) === 1, 1, 0.96, 1, 0.54, 0, 0, 0, 1, 1, 0);
              }
            }
          }
        }
        // Sky Pass 1c: Floating marble island tops & golden cornice rims
        this._drawTerrainPass(bgImg, subImg, 4, 2, camX, camY, W, H, time, cellCount, 0, dayProgress, 0);
      } else {
        this._drawTerrainPass(bgImg, subImg, biomeId, 0, camX, camY, W, H, time, cellCount, mergeCount, dayProgress, wLightCount);
      }

      // ---- PASS 2: WORLD SPACE BATCHING ----
      this._bindTarget(this._worldFbo, W, H, W * 0.5 - camX, H * 0.5 - camY);

      // 2A. Shared Biome Ground Architecture (bridges, bank boulders, autumn plazas & stepping stones)
      const litMode = qL >= 1 ? 1 : 0;
      this._setBlend('normal');
      for (let i = 0; i < this._groundItems.length; i++) {
        const it = this._groundItems[i];
        if (it.shadowW && it.shadowH) {
          this._drawShadow(it.x + 8, it.y + 8, it.shadowW * 0.58, it.shadowH * 0.58, it.shadowAlpha || 0.36);
        } else if (it.shadowRx && it.shadowRy) {
          this._drawShadow(it.x, it.y + (it.shadowOffY || 0), it.shadowRx, it.shadowRy, it.shadowAlpha || 0.24);
        }
        if (isImageReady(it.img)) {
          const tex = this._getImgTex(it.img, false);
          if (it.sliceV) {
            this._drawSlicedBridgeGL(tex, it, litMode);
          } else {
            this._drawTexRect(tex, it.x, it.y, it.w, it.h, 0.5, it.rot || 0, !!it.flipX, 1, 1, 1, it.alpha !== undefined ? it.alpha : 1, 0, 0, 0, 1, 1, litMode);
          }
        }
      }
      // Batched additive bridge lantern glows in one sweep
      for (let i = 0; i < this._groundItems.length; i++) {
        const it = this._groundItems[i];
        if (!it.glowPts || !it.glowColor) continue;
        const c = Math.cos(it.rot || 0);
        const s = Math.sin(it.rot || 0);
        for (let k = 0; k < it.glowPts.length; k++) {
          const gx = it.x + it.glowPts[k][0] * c - it.glowPts[k][1] * s;
          const gy = it.y + it.glowPts[k][0] * s + it.glowPts[k][1] * c;
          this._drawGlow(gx, gy, it.glowR || 30, it.glowColor, it.glowAlpha || 0.34);
        }
      }

      // 2B. Ground props (ponds, crystal/frost/sky pools) + water ripples + pawprints
      this._setBlend('normal');
      for (let i = 0; i < groundProps.length; i++) {
        this._drawPropGL(groundProps[i], A, PROP_SPECS, time, 1);
      }
      for (let i = 0; i < r.waterRipples.length; i++) {
        const wr = r.waterRipples[i];
        const p = clamp(wr.t / wr.dur, 0, 1);
        const rad = 8 + p * 34;
        this._drawCircleSDF(wr.x, wr.y, rad, rad * 0.58, 0.78, 0.96, 1.0, (1 - p) * 0.48, 0.86, true);
      }
      for (let i = 0; i < r.pawprints.length; i++) {
        const pp = r.pawprints[i];
        const pa = clamp(pp.life / pp.maxLife, 0, 1) * 0.34;
        this._drawCircleSDF(pp.x, pp.y, 4.2, 3.0, 0.08, 0.14, 0.10, pa, 0, false);
      }

      // 2C. Runic Shrine Circle (Medium & Ultra: rotating arcane runic shader!)
      if (r.shrine) {
        const sh = r.shrine;
        const col = sh.playerInside ? [1.0, 0.88, 0.42] : [0.48, 0.92, 1.0];
        if (qL >= 1) {
          this._drawShaderQuad(sh.x, sh.y, sh.radius, sh.radius, col[0], col[1], col[2], 0.82, sh.progress || 0, 6, true);
        } else {
          this._drawCircleSDF(sh.x, sh.y, sh.radius, sh.radius, col[0], col[1], col[2], 0.55, 0.94, true);
          this._drawCircleSDF(sh.x, sh.y, sh.radius * (0.25 + 0.75 * sh.progress), sh.radius * (0.25 + 0.75 * sh.progress), col[0], col[1], col[2], 0.24, -1.6, true);
        }
        lights.push({ x: sh.x, y: sh.y, r: 185, color: sh.playerInside ? '#ffe066' : '#7aeaff', intensity: 1.0 });
      }

      this._setGlowDim(glowDim);
      // 2D. Fire Pools, Starfall Telegraphs, Boss Telegraphs, Evolution Auras, Ultimates, Shockwaves
      for (let i = 0; i < r.firePools.length; i++) {
        const fp = r.firePools[i];
        const a = clamp(fp.life / Math.min(1.0, fp.maxLife), 0, 1) * spellAlpha;
        const pulse = 0.92 + 0.08 * Math.sin(time * 9 + fp.x);
        const col = fp.evolved ? [1.0, 0.34, 0.20] : [1.0, 0.54, 0.16];
        if (qL >= 1) {
          this._drawShaderQuad(fp.x, fp.y, fp.radius * 1.06 * pulse, fp.radius * 0.86 * pulse, col[0], col[1], col[2], a * 0.88, (fp.x * 0.07 + fp.y * 0.05) % 6.28, 5, true);
        } else {
          this._drawCircleSDF(fp.x, fp.y, fp.radius * pulse, fp.radius * 0.82 * pulse, col[0], col[1], col[2], a * 0.48, -1.4, true);
          this._drawCircleSDF(fp.x, fp.y, fp.radius * 0.96, fp.radius * 0.78, 1.0, 0.86, 0.45, a * 0.55, 0.88, true);
        }
        // Rising phoenix ember sparks swirling over fire pools
        const emberCount = fp.evolved ? 5 : 3;
        this._setBlend('additive');
        for (let k = 0; k < emberCount; k++) {
          const ep = mod(time * (1.25 + k * 0.18) + k * 0.31 + fp.x * 0.01, 1.0);
          const ang = k * (TAU / emberCount) + time * 1.8 + fp.y * 0.02;
          const dist = fp.radius * (0.28 + 0.52 * Math.sin(ep * Math.PI));
          const ex = fp.x + Math.cos(ang) * dist;
          const ey = fp.y + Math.sin(ang) * dist * 0.72 - ep * (fp.evolved ? 38 : 24);
          const esz = (fp.evolved ? 15 : 11) * (1 - ep * 0.5);
          this._drawTexRect(this.stamps.sparkle, ex, ey, esz, esz, 0.5, time * 4 + k, false, 1.0, fp.evolved ? 0.74 : 0.88, 0.36, (1 - ep) * a * 0.85, 0, 0, 0, 1, 1);
        }
        lights.push({ x: fp.x, y: fp.y, r: fp.radius * 1.45, color: fp.evolved ? '#ff6452' : '#ff8c3b', intensity: 0.85 * a });
      }

      // 2D-B. Joke Weapon Ground Objects (Spore Clouds, Banana Peels, Golden Wok Pancakes — normal blend!)
      if (r.sporeClouds && r.sporeClouds.length > 0) {
        this._setBlend('normal');
        for (let i = 0; i < r.sporeClouds.length; i++) {
          const cl = r.sporeClouds[i];
          const a = clamp(cl.life / Math.min(0.85, cl.maxLife || 1), 0, 1) * spellAlpha;
          const pulse = 0.94 + 0.06 * Math.sin(time * 3.8 + i);
          const st = this._resolveWpnTex(A, cl.evolved ? 'wpn_spore_cloud_evo' : 'wpn_spore_cloud', cl.evolved ? this.stamps.spore_cloud_evo : this.stamps.spore_cloud);
          if (st) {
            const sz = (cl.radius || 68) * 2.28 * pulse;
            const rot = (cl.rot || 0) + time * (cl.evolved ? 0.34 : 0.22) * ((i & 1) ? -1 : 1);
            this._drawTexRect(st, cl.x, cl.y, sz, sz, 0.5, rot, false, 1, 1, 1, a * (cl.evolved ? 0.56 : 0.50), 0, 0, 0, 1, 1, 0);
            if (cl.evolved) {
              lights.push({ x: cl.x, y: cl.y, r: (cl.radius || 68) * 1.15, color: '#c8ff66', intensity: 0.34 * a });
            }
          }
        }
      }
      if (r.bananaPeels && r.bananaPeels.length > 0) {
        this._setBlend('normal');
        for (let i = 0; i < r.bananaPeels.length; i++) {
          const bp = r.bananaPeels[i];
          const a = clamp(bp.life / 0.6, 0, 1);
          const st = this._resolveWpnTex(A, bp.evolved ? 'wpn_banana_evo' : 'wpn_banana', bp.evolved ? this.stamps.banana_peel_evo : this.stamps.banana_peel);
          if (st) {
            const sz = Math.max(48, (bp.radius || 24) * 2.40);
            this._drawShadow(bp.x, bp.y + sz * 0.22, sz * 0.34, sz * 0.14, 0.28 * a);
            this._drawTexRect(st, bp.x, bp.y, sz, sz, 0.5, bp.rot || 0, false, 1, 1, 1, a, 0, 0, 0, 1, 1, litMode);
            if (bp.evolved) {
              lights.push({ x: bp.x, y: bp.y, r: 58, color: '#ffe066', intensity: 0.34 * a });
            }
          }
        }
      }
      if (r.pancakes && r.pancakes.length > 0) {
        const pkTex = this._resolveWpnTex(A, 'wpn_pancake', this.stamps.pancake);
        if (pkTex) {
          this._setBlend('normal');
          for (let i = 0; i < r.pancakes.length; i++) {
            const pk = r.pancakes[i];
            const a = clamp(pk.life / 0.8, 0, 1);
            const bob = Math.sin(time * 4.8 + (pk.seed || 0)) * 3.0;
            this._drawShadow(pk.x, pk.y + 13, 18, 8, 0.30 * a);
            this._drawTexRect(pkTex, pk.x, pk.y + bob, 50, 50, 0.5, 0, false, 1, 1, 1, a, 0, 0, 0, 1, 1, litMode);
            lights.push({ x: pk.x, y: pk.y, r: 62, color: '#ffe07a', intensity: 0.48 * a });
          }
        }
      }

      for (let i = 0; i < r.starfalls.length; i++) {
        const sf = r.starfalls[i];
        if (!sf.impacted) {
          const p = clamp(sf.t / sf.delay, 0, 1);
          const sc = sf.evolved ? [0.92, 0.76, 1.0] : [1.0, 0.88, 0.44];
          this._drawCircleSDF(sf.x, sf.y, sf.radius, sf.radius, sc[0], sc[1], sc[2], (0.38 + 0.45 * p) * spellAlpha, 0.92, true);
          this._drawCircleSDF(sf.x, sf.y, sf.radius * p, sf.radius * p, 1.0, 0.95, 0.72, 0.24 * spellAlpha, -1.3, true);
          this._setBlend('additive');
          const retSz = sf.radius * (0.58 + 0.24 * (1 - p));
          this._drawTexRect(this.stamps.star5, sf.x, sf.y, retSz, retSz, 0.5, time * 2.2 + i, false, sc[0], sc[1], sc[2], (0.32 + 0.48 * p) * spellAlpha, 0, 0, 0, 1, 1);
        }
      }

      for (let i = 0; i < r.bossTelegraphs.length; i++) {
        const tg = r.bossTelegraphs[i];
        const p = clamp(tg.t / tg.dur, 0, 1);
        const pulse = 0.7 + 0.3 * Math.sin(time * 18);
        if (tg.type === 'line' && tg.extra) {
          const ex = tg.x + Math.cos(tg.extra.angle) * tg.extra.length;
          const ey = tg.y + Math.sin(tg.extra.angle) * tg.extra.length;
          this._drawLineQuad(tg.x, tg.y, ex, ey, tg.extra.width || 44, 1.0, 0.28, 0.36, (0.24 + 0.34 * p) * pulse, true);
          this._drawLineQuad(tg.x, tg.y, ex, ey, (tg.extra.width || 44) * p, 1.0, 0.65, 0.55, 0.28, true);
        } else if (tg.type === 'ring' && tg.extra) {
          const ir = clamp((tg.extra.innerRadius || 60) / Math.max(1, tg.radius), 0.1, 0.95);
          this._drawCircleSDF(tg.x, tg.y, tg.radius, tg.radius, 1.0, 0.30, 0.38, (0.26 + 0.35 * p) * pulse, ir, true);
        } else {
          this._drawCircleSDF(tg.x, tg.y, tg.radius, tg.radius, 1.0, 0.28, 0.38, (0.22 + 0.30 * p) * pulse, 0.92, true);
          this._drawCircleSDF(tg.x, tg.y, tg.radius * p, tg.radius * p, 1.0, 0.45, 0.48, 0.26 * pulse, 0, true);
        }
      }

      const pl = r.player;
      for (let i = 0; i < r.evolutionIds.length; i++) {
        const rad = (72 + i * 10) * r.stats.areaMult;
        this._drawCircleSDF(pl.x, pl.y, rad, rad * 0.52, 1.0, 0.86, 0.48, 0.26 * spellAlpha, 0.92, true);
      }

      // Collect live screen-space distortion waves for Ultra Post-Processing!
      let waveCount = 0;
      const pushWave = (wx, wy, radWorld, strength) => {
        if (!usePost || waveCount >= 6 || strength <= 0.001) return;
        const sx = (wx - camX + W * 0.5) / W;
        const sy = 1.0 - (wy - camY + H * 0.5) / H;
        const rNorm = radWorld / Math.max(1, H);
        if (sx < -rNorm - 0.2 || sx > 1 + rNorm + 0.2 || sy < -rNorm - 0.2 || sy > 1 + rNorm + 0.2) return;
        const o = waveCount * 4;
        this._wavesBuf[o] = sx;
        this._wavesBuf[o + 1] = sy;
        this._wavesBuf[o + 2] = rNorm;
        this._wavesBuf[o + 3] = strength;
        waveCount++;
      };

      let frostFreeze = 0;
      if (r.ult && r.ult.active) {
        const u = r.ult;
        const p = clamp(1 - u.activeTimeLeft / Math.max(0.1, u.activeDuration), 0, 1);
        const ux = r.fox.id === 'star' ? u.originX : pl.x;
        const uy = r.fox.id === 'star' ? u.originY : pl.y;
        const urad = r.fox.id === 'star' ? 460 : r.fox.id === 'bear' ? 440 : r.fox.id === 'lynx' ? (215 * r.stats.areaMult) : r.fox.id === 'badger' ? (((u.def && u.def.params && u.def.params.slamRadius) || 320) * r.stats.areaMult) : 340;
        const uRgb = getColorRGB(u.def.color || '#ffe484');
        if (qL >= 1) {
          this._drawShaderQuad(ux, uy, urad, urad, uRgb[0], uRgb[1], uRgb[2], (0.56 + 0.14 * Math.sin(time * 7)) * spellAlpha, 1 - p, 6, true);
        } else {
          this._drawCircleSDF(ux, uy, urad, urad, uRgb[0], uRgb[1], uRgb[2], (0.34 + 0.16 * Math.sin(time * 9)) * spellAlpha, 0.94, true);
          this._drawCircleSDF(ux, uy, urad * 0.85, urad * 0.85, uRgb[0], uRgb[1], uRgb[2], 0.18 * (1 - p * 0.5) * spellAlpha, -1.8, true);
        }
        lights.push({ x: ux, y: uy, r: Math.min(420, urad), color: u.def.color || '#ffe484', intensity: 1.25 });
        if (p < 0.22) {
          pushWave(ux, uy, urad * (0.18 + (p / 0.22) * 1.15), 0.022 * (1 - p / 0.22));
        }
        if (r.fox.id === 'bear') {
          frostFreeze = clamp(Math.min(p * 6, (1 - p) * 5), 0, 1);
        }
      }

      for (let i = 0; i < r.shockwaves.length; i++) {
        const sw = r.shockwaves[i];
        if (sw.t < 0) continue;
        const p = clamp(sw.t / sw.dur, 0, 1);
        const inv = 1 - p;
        const rad = sw.radius * (0.22 + 0.78 * p);

        if (sw.kind === 'harp') {
          // Złota Harfa / Astralna Symfonia: potrójna pięciolinia, złoty emblemat harfy, drgające struny i spirala świecących nut!
          const evo = Boolean(sw.evolved);
          const rCol = evo ? [0.84, 0.64, 1.0] : [1.0, 0.88, 0.44];
          const rCol2 = evo ? [0.54, 0.94, 1.0] : [1.0, 0.96, 0.74];
          // Soft musical aura fill + triple concentric golden stave rings
          this._drawCircleSDF(sw.x, sw.y, rad * 0.96, rad * 0.96, rCol[0], rCol[1], rCol[2], inv * 0.14 * spellAlpha, -1.5, true);
          this._drawCircleSDF(sw.x, sw.y, rad, rad, 1.0, 0.90, 0.48, inv * 0.78 * spellAlpha, clamp(0.89 + p * 0.06, 0.82, 0.965), true);
          this._drawCircleSDF(sw.x, sw.y, rad * 0.87, rad * 0.87, rCol[0], rCol[1], rCol[2], inv * 0.56 * spellAlpha, clamp(0.91 + p * 0.05, 0.85, 0.97), true);
          this._drawCircleSDF(sw.x, sw.y, rad * 0.74, rad * 0.74, rCol2[0], rCol2[1], rCol2[2], inv * 0.38 * spellAlpha, clamp(0.92 + p * 0.04, 0.86, 0.975), true);

          // Luminous Golden Harp Emblem & Vibrating Harp Strings during initial pluck!
          if (p < 0.66) {
            const hFade = clamp(Math.min(p * 6.5, (0.66 - p) / 0.36), 0, 1) * spellAlpha;
            const hy = sw.y - 14 - p * 14;
            const hSz = (evo ? 96 : 82) * (0.82 + p * 0.42);
            this._drawGlow(sw.x, hy, hSz * 0.72, evo ? '#b88aff' : '#ffd866', hFade * 0.30);
            this._setBlend('additive');
            this._drawTexRect(this.stamps.harp_emblem, sw.x, hy, hSz, hSz, 0.5, Math.sin(time * 7 + i) * 0.06, false, 1.0, evo ? 0.90 : 0.98, evo ? 1.0 : 0.78, hFade * 0.80, 0, 0, 0, 1, 1);
            // 6 vibrating golden harp strings fanning across the chord origin
            if (p < 0.48) {
              const sFade = clamp((0.48 - p) / 0.32, 0, 1) * spellAlpha;
              for (let s = 0; s < 6; s++) {
                const frac = (s - 2.5) / 2.5;
                const sx = sw.x + frac * (evo ? 32 : 25);
                const sH = (evo ? 42 : 34) - Math.abs(frac) * 12;
                const vib = Math.sin(time * 52 + s * 1.65) * (1 - p * 1.9) * 5.2;
                const sr = evo && (s & 1) ? 0.72 : 1.0;
                const sg = evo && (s & 1) ? 0.86 : 0.92;
                const sb = evo && (s & 1) ? 1.0 : 0.55;
                this._drawLineQuad(sx, hy - sH * 0.5, sx + vib, hy, 2.0, sr, sg, sb, sFade * 0.58, true);
                this._drawLineQuad(sx + vib, hy, sx, hy + sH * 0.5, 2.0, sr, sg, sb, sFade * 0.58, true);
              }
            }
          }

          // Spiraling glowing musical notes (♪ & ♫) riding the expanding chord crest!
          const noteCount = evo ? 12 : 8;
          this._setBlend('additive');
          for (let k = 0; k < noteCount; k++) {
            const ang = (k / noteCount) * TAU + p * (evo ? 1.55 : 1.20) + i * 0.45;
            const nRad = rad * (k % 2 === 0 ? 0.96 : 0.80);
            const nx = sw.x + Math.cos(ang) * nRad;
            const ny = sw.y + Math.sin(ang) * nRad - p * 22 - Math.sin(time * 7 + k * 1.4) * 4.5;
            const nTex = (k % 2 === 0) ? this.stamps.note_beamed : this.stamps.note_eighth;
            const nSz = (evo ? 31 : 26) * (0.78 + 0.34 * Math.sin(p * Math.PI));
            const nRot = Math.sin(time * 6 + k * 1.7) * 0.24;
            let nr = 1.0, ng = 0.94, nb = 0.62;
            if (evo) {
              if (k % 3 === 1) { nr = 0.66; ng = 0.96; nb = 1.0; }
              else if (k % 3 === 2) { nr = 0.90; ng = 0.72; nb = 1.0; }
            } else if (k % 2 === 1) {
              nr = 1.0; ng = 0.98; nb = 0.84;
            }
            this._drawTexRect(nTex, nx, ny, nSz, nSz, 0.5, nRot, false, nr, ng, nb, inv * 0.96 * spellAlpha, 0, 0, 0, 1, 1);
            // Tiny golden harmonic glint between notes
            const sAng = ang + (TAU / noteCount) * 0.5;
            const sx = sw.x + Math.cos(sAng) * (rad * 0.91);
            const sy = sw.y + Math.sin(sAng) * (rad * 0.91) - p * 12;
            this._drawTexRect(this.stamps.sparkle, sx, sy, 13 * inv + 4, 13 * inv + 4, 0.5, time * 5 + k, false, nr, ng, nb, inv * 0.72 * spellAlpha, 0, 0, 0, 1, 1);
          }
          lights.push({ x: sw.x, y: sw.y, r: rad * 1.25, color: evo ? '#d4a6ff' : '#ffe278', intensity: 0.72 * inv });
          pushWave(sw.x, sw.y, rad, (evo ? 0.014 : 0.010) * inv);

        } else if (sw.kind === 'dewnova' || sw.kind === 'frost_pulse') {
          // Bańka Rosy / Pałac Wiecznego Szronu: migocząca fala wody + bąbelki rosy + wirujące płatki śniegu!
          const isFrost = Boolean(sw.evolved || sw.kind === 'frost_pulse');
          const c1 = isFrost ? [0.72, 0.96, 1.0] : [0.46, 0.92, 1.0];
          this._drawCircleSDF(sw.x, sw.y, rad, rad, c1[0], c1[1], c1[2], inv * 0.84 * spellAlpha, clamp(0.84 + p * 0.10, 0.78, 0.96), true);
          this._drawCircleSDF(sw.x, sw.y, rad * 0.90, rad * 0.90, c1[0], c1[1], c1[2], inv * 0.24 * spellAlpha, -1.5, true);
          if (isFrost) {
            this._drawCircleSDF(sw.x, sw.y, rad * 0.68, rad * 0.68, 0.92, 0.99, 1.0, inv * 0.60 * spellAlpha, 0.90, true);
          }
          // Rising iridescent dew bubbles riding the wave crest
          const bCount = isFrost ? 10 : 8;
          this._setBlend('additive');
          for (let k = 0; k < bCount; k++) {
            const ang = (k / bCount) * TAU + p * 0.55 + i * 0.6;
            const bRad = rad * (0.86 + (k % 2) * 0.12);
            const bx = sw.x + Math.cos(ang) * bRad;
            const by = sw.y + Math.sin(ang) * bRad - p * 18;
            const bSz = (20 + (k % 3) * 6) * (0.76 + 0.34 * inv);
            this._drawTexRect(this.stamps.dew_bubble, bx, by, bSz, bSz, 0.5, 0, false, 0.88, 0.99, 1.0, inv * 0.98 * spellAlpha, 0, 0, 0, 1, 1);
          }
          if (isFrost) {
            for (let k = 0; k < 8; k++) {
              const ang = (k / 8) * TAU - p * 1.1;
              const fx = sw.x + Math.cos(ang) * rad * 0.95;
              const fy = sw.y + Math.sin(ang) * rad * 0.95;
              const fSz = 32 * (0.70 + 0.40 * Math.sin(p * Math.PI));
              this._drawTexRect(this.stamps.snowflake, fx, fy, fSz, fSz, 0.5, time * 3.8 + k, false, 0.92, 0.98, 1.0, inv * 0.98 * spellAlpha, 0, 0, 0, 1, 1);
            }
          }
          lights.push({ x: sw.x, y: sw.y, r: rad * 1.35, color: isFrost ? '#b6f2ff' : '#7aeaff', intensity: 0.78 * inv });
          pushWave(sw.x, sw.y, rad, (isFrost ? 0.015 : 0.011) * inv);

        } else if (sw.kind === 'oak_root') {
          // Gniew Pradawnego Dębu: szmaragdowo-złota fala + rozgałęzione korzenie i fruwające liście!
          this._drawCircleSDF(sw.x, sw.y, rad, rad, 0.52, 0.98, 0.44, inv * 0.78 * spellAlpha, clamp(0.84 + p * 0.10, 0.78, 0.96), true);
          this._drawCircleSDF(sw.x, sw.y, rad * 0.88, rad * 0.88, 0.76, 1.0, 0.50, inv * 0.24 * spellAlpha, -1.5, true);
          for (let k = 0; k < 6; k++) {
            const ang = (k / 6) * TAU + i * 0.52;
            const rx = sw.x + Math.cos(ang) * rad * 1.06;
            const ry = sw.y + Math.sin(ang) * rad * 1.06;
            this._drawJaggedBolt(sw.x, sw.y, rx, ry, 5.5, 0.48, 0.96, 0.42, inv * 0.86 * spellAlpha, i * 13 + k * 7, true);
            const lx = sw.x + Math.cos(ang + 0.28) * rad * 0.92;
            const ly = sw.y + Math.sin(ang + 0.28) * rad * 0.92 - p * 16;
            this._setBlend('additive');
            this._drawTexRect(this.stamps.leaf, lx, ly, 24, 20, 0.5, ang + p * 3.2, false, k % 2 ? 0.96 : 0.58, 0.96, k % 2 ? 0.42 : 0.46, inv * 0.92 * spellAlpha, 0, 0, 0, 1, 1);
          }
          lights.push({ x: sw.x, y: sw.y, r: rad * 1.3, color: '#7ef268', intensity: 0.75 * inv });
          pushWave(sw.x, sw.y, rad, 0.013 * inv);

        } else if (sw.kind === 'palisade') {
          // Ult Bobra (Twierdza Palisady): szmaragdowo-złota fala uderzeniowa z palikami i liśćmi!
          const pRgb = getColorRGB(sw.color || '#78f0a4');
          this._drawCircleSDF(sw.x, sw.y, rad, rad, pRgb[0], pRgb[1], pRgb[2], inv * 0.84 * spellAlpha, clamp(0.84 + p * 0.10, 0.78, 0.96), true);
          this._drawCircleSDF(sw.x, sw.y, rad * 0.86, rad * 0.86, 1.0, 0.88, 0.44, inv * 0.52 * spellAlpha, clamp(0.88 + p * 0.08, 0.82, 0.97), true);
          this._drawCircleSDF(sw.x, sw.y, rad * 0.92, rad * 0.92, pRgb[0], pRgb[1], pRgb[2], inv * 0.20 * spellAlpha, -1.5, true);
          const stakeCount = 10;
          for (let k = 0; k < stakeCount; k++) {
            const ang = (k / stakeCount) * TAU + i * 0.31;
            const r0 = rad * 0.84;
            const r1 = rad * 1.04;
            const sx0 = sw.x + Math.cos(ang) * r0;
            const sy0 = sw.y + Math.sin(ang) * r0;
            const sx1 = sw.x + Math.cos(ang) * r1;
            const sy1 = sw.y + Math.sin(ang) * r1 - 8 * inv;
            this._drawLineQuad(sx0, sy0, sx1, sy1, 5.2 * inv + 1.4, 0.82, 0.62, 0.34, inv * 0.90 * spellAlpha, false);
            this._setBlend('additive');
            this._drawTexRect(this.stamps.sparkle, sx1, sy1, 16 * inv + 5, 16 * inv + 5, 0.5, time * 5 + k, false, pRgb[0], pRgb[1], pRgb[2], inv * 0.88 * spellAlpha, 0, 0, 0, 1, 1);
          }
          lights.push({ x: sw.x, y: sw.y, r: rad * 1.35, color: sw.color || '#78f0a4', intensity: 0.85 * inv });
          pushWave(sw.x, sw.y, rad, 0.015 * inv);

        } else {
          // moon_burst / synergy_nova
          const col = sw.kind === 'synergy_nova' ? getColorRGB(sw.color || '#ffe28c') : [0.76, 0.88, 1.0];
          this._drawCircleSDF(sw.x, sw.y, rad, rad, col[0], col[1], col[2], inv * 0.80 * spellAlpha, clamp(0.84 + p * 0.10, 0.75, 0.96), true);
          this._drawCircleSDF(sw.x, sw.y, rad * 0.92, rad * 0.92, col[0], col[1], col[2], inv * 0.20 * spellAlpha, -1.5, true);
          this._setBlend('additive');
          for (let k = 0; k < 6; k++) {
            const ang = (k / 6) * TAU + p * 1.2;
            const sx = sw.x + Math.cos(ang) * rad * 0.94;
            const sy = sw.y + Math.sin(ang) * rad * 0.94;
            this._drawTexRect(this.stamps.sparkle, sx, sy, 18 * inv + 6, 18 * inv + 6, 0.5, time * 5 + k, false, col[0], col[1], col[2], inv * 0.85 * spellAlpha, 0, 0, 0, 1, 1);
          }
          if (sw.kind === 'synergy_nova') {
            lights.push({ x: sw.x, y: sw.y, r: sw.radius * 1.3, color: sw.color || '#ffe28c', intensity: 0.9 * inv });
            pushWave(sw.x, sw.y, rad, 0.018 * inv);
          } else {
            pushWave(sw.x, sw.y, rad, 0.012 * inv);
          }
        }
      }

      // 2E. Pickups (100% pre-baked GL stamps + hand-painted pickup_stardust.png!)
      const hasStardustSpr = !!(A && isImageReady(A.pickup_stardust));
      const stardustTex = hasStardustSpr ? this._getImgTex(A.pickup_stardust, false) : (this.stamps.stardust || this.stamps.xp2);
      this._setBlend('normal');
      for (let i = 0; i < r.pickups.length; i++) {
        const pk = r.pickups[i];
        if (pk.x < worldLeft || pk.x > worldRight || pk.y < worldTop || pk.y > worldBottom) continue;
        const bob = Math.sin(time * 4.4 + pk.x * 0.05 + pk.y * 0.03) * 3.0;
        let stTex = this.stamps.xp0;
        let sz = 44;
        if (pk.type === 'stardust') {
          const pulse = 0.92 + 0.08 * Math.sin(time * 6.2 + pk.x * 0.08);
          this._drawShadow(pk.x, pk.y + 10, 13, 5.5, 0.28);
          this._drawGlow(pk.x, pk.y + bob, 32 * pulse, '#e6ccff', 0.44);
          this._setBlend('normal');
          const rot = hasStardustSpr ? Math.sin(time * 3.2 + pk.x * 0.04) * 0.14 : 0;
          const sdSz = hasStardustSpr ? (42 * pulse) : 54;
          this._drawTexRect(stardustTex, pk.x, pk.y + bob, sdSz, sdSz, 0.5, rot, false, 1, 1, 1, 1, 0, 0, 0, 1, 1);
          lights.push({ x: pk.x, y: pk.y, r: 56, color: '#f2d6ff', intensity: 0.70 });
          continue;
        } else if (pk.type === 'berry' || pk.type === 'heal') {
          stTex = this.stamps.berry; sz = 50;
        } else if (pk.type === 'magnet') {
          stTex = this.stamps.magnet; sz = 58;
        } else {
          const tr = pk.tier || 0;
          stTex = tr >= 2 ? this.stamps.xp2 : tr === 1 ? this.stamps.xp1 : this.stamps.xp0;
          sz = tr >= 2 ? 54 : tr === 1 ? 48 : 44;
        }
        this._drawTexRect(stTex, pk.x, pk.y + bob, sz, sz, 0.53, 0, false, 1, 1, 1, 1, 0, 0, 0, 1, 1);
      }

      // ---- PASS 3: Y-SORTED WORLD ENTITIES (Walls, Pillars, Trees, Props, Enemies, Bosses, Lisek) ----
      this._deferredGlows.length = 0;
      this._setBlend('normal');
      for (let i = 0; i < ySorted.length; i++) {
        const item = ySorted[i];
        if (item.kind === 'arch') {
          this._drawBiomeYItemGL(item);
        } else if (item.kind === 'prop') {
          const pr = item.prop;
          let alpha = 1;
          if (engine._isTallTree && engine._isTallTree(pr.type)) {
            const s = pr.scale || 1;
            const behind = pl.y < pr.y - 4 && (pr.y - pl.y) < 195 * s && Math.abs(pl.x - pr.x) < 88 * s;
            const targetA = behind ? 0.52 : 1.0;
            pr._fadeAlpha = (pr._fadeAlpha === undefined ? 1 : pr._fadeAlpha) + (targetA - (pr._fadeAlpha === undefined ? 1 : pr._fadeAlpha)) * 0.18;
            alpha = pr._fadeAlpha;
          }
          this._drawPropGL(pr, A, PROP_SPECS, time, alpha);
        } else if (item.kind === 'merchant') {
          this._drawPropGL({ type: 'badger_merchant', x: item.m.x, y: item.m.y, scale: 1.08, seed: item.m.seed }, A, PROP_SPECS, time, 1);
        } else if (item.kind === 'pact') {
          this._drawPropGL({ type: 'pact_altar', x: item.pa.x, y: item.pa.y, scale: 1.08, seed: item.pa.seed }, A, PROP_SPECS, time, 1);
        } else if (item.kind === 'chest') {
          this._drawPropGL({ type: 'chest', x: item.ch.x, y: item.ch.y, scale: 1.05, seed: item.ch.seed }, A, PROP_SPECS, time, 1);
        } else if (item.kind === 'shrine_prop') {
          const sh = item.sh;
          const shType = item.biome === 'autumn' ? 'autumn_shrine' : 'runestone';
          this._drawPropGL({ type: shType, x: sh.x, y: sh.y, scale: 0.94, seed: 1.7 }, A, PROP_SPECS, time, 1);
          if (sh.playerInside || (sh.progress || 0) > 0.02) {
            const pGlow = 0.88 + 0.12 * Math.sin(time * 5.2);
            this._queueGlow(sh.x, sh.y - 44, (58 + (sh.progress || 0) * 28) * pGlow, sh.playerInside ? '#ffe478' : '#7aeaff', 0.36 + (sh.progress || 0) * 0.24);
          }
        } else if (item.kind === 'clone') {
          this._drawMoonCloneGL(engine, item.mc, time);
        } else if (item.kind === 'turret') {
          const tur = item.tur;
          const evo = Boolean(tur.evolved);
          const aim = tur.aimAngle || 0;
          const recoil = tur.recoil || 0;
          const bob = Math.sin(time * 4.2 + tur.x * 0.03) * 1.6;
          const lifeFrac = clamp(tur.life / Math.max(0.1, tur.maxLife || 16), 0, 1);
          const auraR = evo ? 42 : 34;
          if (tur.boosted) {
            this._drawCircleSDF(tur.x, tur.y + 3, auraR * 1.12, auraR * 0.50, 1.0, 0.88, 0.36, 0.48 * spellAlpha, 0.86, true);
          } else {
            this._drawCircleSDF(tur.x, tur.y + 3, auraR, auraR * 0.45, evo ? 0.52 : 0.44, 0.96, evo ? 0.78 : 0.58, 0.28 * spellAlpha, 0.88, true);
          }
          const bKey = evo ? 'wpn_turret_base_evo' : 'wpn_turret_base';
          const hKey = evo ? 'wpn_turret_head_evo' : 'wpn_turret_head';
          const hasBaseImg = !!(A && isImageReady(A[bKey]));
          const bSt = this._resolveWpnTex(A, bKey, evo ? this.stamps.turret_base_evo : this.stamps.turret_base);
          const hSt = this._resolveWpnTex(A, hKey, evo ? this.stamps.turret_head_evo : this.stamps.turret_head);
          this._setBlend('normal');
          this._drawShadow(tur.x, tur.y + 3, evo ? 26 : 24, evo ? 11 : 10, 0.34);
          if (qL >= 1) {
            this._drawCastShadow(tur.x, tur.y + 3, evo ? 24 : 22, evo ? 10 : 9, 0.28, 0.85);
          }
          if (bSt) {
            const bSz = evo ? 70 : 64;
            this._drawTexRect(bSt, tur.x, tur.y, bSz, bSz, hasBaseImg ? 0.78 : 0.72, 0, false, 1, 1, 1, 1, 0, 0, 0, 1, 1, litMode);
          }
          const hx = tur.x - Math.cos(aim) * recoil * 5.5;
          const hy = tur.y - (hasBaseImg ? (evo ? 34 : 29) : 23) + bob - Math.sin(aim) * recoil * 5.5;
          if (hSt) {
            const hSz = evo ? 54 : 50;
            const flipHeadV = !evo && Math.cos(aim) < 0;
            this._drawTexRect(hSt, hx, hy, hSz, hSz, 0.5, aim, false, 1, 1, 1, 1, 0, 0, flipHeadV ? 1 : 0, 1, flipHeadV ? 0 : 1, litMode);
          }
          // Compact lifespan bar beneath turret
          const bw = 28;
          this._drawLineQuad(tur.x - bw * 0.5, tur.y + 11, tur.x + bw * 0.5, tur.y + 11, 4.0, 0.08, 0.11, 0.09, 0.72, false);
          if (lifeFrac > 0.01) {
            const fc = tur.boosted ? [1.0, 0.90, 0.38] : (evo ? [0.44, 0.96, 0.78] : [0.48, 0.92, 0.54]);
            this._drawLineQuad(tur.x - bw * 0.5 + 1, tur.y + 11, tur.x - bw * 0.5 + 1 + (bw - 2) * lifeFrac, tur.y + 11, 2.2, fc[0], fc[1], fc[2], 0.95, false);
          }
          this._queueGlow(hx + Math.cos(aim) * 12, hy + Math.sin(aim) * 12, evo ? 26 : 20, evo ? '#ffe478' : '#7ef5a8', (tur.boosted ? 0.62 : 0.40) * spellAlpha);
        } else if (item.kind === 'ult_clone') {
          const heroAsset = r.foxAsset || r.fox.asset;
          const atlasImg = A[`${heroAsset}_anim`];
          const useAtlas = !!(isImageReady(atlasImg) && atlasImg.naturalWidth >= 512);
          const img = useAtlas ? atlasImg : A[heroAsset];
          if (isImageReady(img)) {
            const CELL = useAtlas ? (atlasImg.naturalWidth / 4) : 0;
            const srcRect = useAtlas ? { sx: 1 * CELL, sy: 2 * CELL, sw: CELL, sh: CELL } : null;
            const sz = useAtlas ? { w: 96, h: 96 } : this._fitSize(img, 76);
            const anchorY = useAtlas ? 0.9375 : 0.78;
            this._drawSpriteEntityGL(img, item.cl.x, item.cl.y, sz.w, sz.h, {
              srcRect, anchorY,
              facing: item.cl.facing !== undefined ? item.cl.facing : pl.facing,
              hopY: 6 + Math.sin(time * 12) * 3, alpha: 0.82,
              tintColor: '#d4e2ff', glowColor: '#c2d8ff', glowRadius: 46, time
            });
          }
        } else if (item.kind === 'enemy') {
          this._drawEnemyGL(engine, item.e, time);
        } else if (item.kind === 'player') {
          this._drawPlayerGL(engine, time);
        }
      }
      // Flush all pillar/prop/entity additive glows in ONE single batched draw call!
      this._flushDeferredGlows();

      // ---- PASS 4: SPELLS OVER CHARACTERS & ALL PARTICLES (Batched!) ----
      if (r._currentFireflyOrbs && r.weapons.fireflies > 0) {
        const lvl = r.evolutions.fireflies ? 6 : r.weapons.fireflies;
        const meteorBoost = (r.fireflyMeteorTimer || 0) > 0;
        const col = meteorBoost ? '#ff8b38' : (lvl >= 6 ? '#ffb84d' : '#ffe066');
        // Korona Słońca (ewolucja Świetlików) lub Rój Meteorów: świetlisty pierścień łączący świetliki!
        if ((lvl >= 6 || meteorBoost) && r._currentFireflyOrbs.length > 0) {
          const orb0 = r._currentFireflyOrbs[0];
          const crownR = Math.hypot(orb0.x - pl.x, orb0.y - pl.y);
          if (crownR > 16) {
            this._drawCircleSDF(pl.x, pl.y, crownR, crownR, 1.0, meteorBoost ? 0.56 : 0.80, meteorBoost ? 0.22 : 0.34, (meteorBoost ? 0.36 : 0.28) * spellAlpha, 0.94, true);
          }
        }
        for (let i = 0; i < r._currentFireflyOrbs.length; i++) {
          const orb = r._currentFireflyOrbs[i];
          const orbAng = Math.atan2(orb.y - pl.y, orb.x - pl.x) + Math.PI * 0.5;
          const buzz = 0.88 + 0.22 * Math.sin(time * 42 + i * 2.1);
          const fSz = (lvl >= 6 || meteorBoost ? 32 : 26);
          this._drawRibbon(r.fireflyTrails[i], orb.x, orb.y, (lvl >= 6 || meteorBoost) ? 11 : 8, col, '#ffffff', 0.72 * spellAlpha);
          this._drawGlow(orb.x, orb.y, (lvl >= 6 || meteorBoost) ? 24 : 19, col, 0.48 * spellAlpha);
          this._setBlend('additive');
          this._drawTexRect(this.stamps.firefly_bug, orb.x, orb.y, fSz * buzz, fSz, 0.5, orbAng, false, 1.0, meteorBoost ? 0.62 : (lvl >= 6 ? 0.84 : 0.98), meteorBoost ? 0.28 : (lvl >= 6 ? 0.50 : 0.78), 0.92 * spellAlpha, 0, 0, 0, 1, 1);
          this._drawTexRect(this.stamps.sparkle, orb.x, orb.y, (lvl >= 6 || meteorBoost) ? 16 : 13, (lvl >= 6 || meteorBoost) ? 16 : 13, 0.5, time * 5 + i, false, 1, 0.98, 0.86, 0.76 * spellAlpha, 0, 0, 0, 1, 1);
          lights.push({ x: orb.x, y: orb.y, r: 74, color: col, intensity: meteorBoost ? 0.76 : 0.68 });
        }
      }

      if (r.hiveCompanion) {
        const hiveTex = this._resolveWpnTex(A, 'wpn_hive_queen', this.stamps.hive_queen);
        if (hiveTex) {
          const hc = r.hiveCompanion;
          const hbob = Math.sin(time * 3.8) * 4.5;
          this._setBlend('normal');
          this._drawShadow(hc.x, hc.y + 24, 18, 8, 0.24 * spellAlpha);
          this._drawGlow(hc.x, hc.y + hbob, 34, '#ffd858', 0.30 * spellAlpha);
          this._setBlend('normal');
          this._drawTexRect(hiveTex, hc.x, hc.y + hbob, 64, 64, 0.52, Math.sin(time * 2.6) * 0.08, false, 1, 1, 1, 1, 0, 0, 0, 1, 1, litMode);
        }
      }

      for (let i = 0; i < r.bees.length; i++) {
        const bee = r.bees[i];
        const beeTex = this._resolveWpnTex(A, bee.evolved ? 'wpn_bee_evo' : 'wpn_bee', this.stamps.bee);
        if (!beeTex) continue;
        const bSz = (bee.evolved ? 42 : 36) + Math.sin(time * 48 + i * 1.9) * 2.8;
        const bAng = bee.angle || 0;
        const flipX = Math.cos(bAng) < 0;
        const tilt = Math.sin(bAng) * 0.28 * (flipX ? -1 : 1);
        this._drawRibbon(bee.trail, bee.x, bee.y, bee.evolved ? 8.5 : 7, bee.evolved ? '#ffbe30' : '#ffd858', '#fff8d4', 0.62 * spellAlpha);
        this._drawGlow(bee.x, bee.y, bee.evolved ? 22 : 17, bee.evolved ? '#ffc438' : '#ffd858', 0.28 * spellAlpha);
        this._setBlend('normal');
        this._drawTexRect(beeTex, bee.x, bee.y, bSz, bSz, 0.5, tilt, flipX, 1, 1, 1, spellAlpha, 0, 0, 0, 1, 1, litMode);
      }

      if ((r.harpEmblemTimer || 0) > 0 && this.stamps.harp_emblem) {
        const evo = Boolean(r.harpEmblemEvolved);
        const hFade = clamp(r.harpEmblemTimer / 0.25, 0, 1) * spellAlpha;
        const hx = pl.x + 28;
        const hy = pl.y - 58 - (1 - hFade) * 6;
        const hSz = evo ? 62 : 54;
        this._drawGlow(hx, hy, hSz * 0.62, evo ? '#c892ff' : '#ffe066', hFade * 0.22);
        this._setBlend('additive');
        this._drawTexRect(this.stamps.harp_emblem, hx, hy, hSz, hSz, 0.5, Math.sin(time * 8) * 0.06, false, 1.0, evo ? 0.90 : 0.98, evo ? 1.0 : 0.76, hFade * 0.78, 0, 0, 0, 1, 1);
        for (let s = 0; s < 5; s++) {
          const frac = (s - 2) / 2;
          const sx = hx + frac * (evo ? 18 : 15);
          const sH = (evo ? 25 : 20) - Math.abs(frac) * 7;
          const vib = Math.sin(time * 52 + s * 1.7) * 3.4 * hFade;
          this._drawLineQuad(sx, hy - sH * 0.5, sx + vib, hy, 1.6, evo && (s & 1) ? 0.72 : 1.0, evo && (s & 1) ? 0.90 : 0.94, evo && (s & 1) ? 1.0 : 0.58, hFade * 0.50, true);
          this._drawLineQuad(sx + vib, hy, sx, hy + sH * 0.5, 1.6, evo && (s & 1) ? 0.72 : 1.0, evo && (s & 1) ? 0.90 : 0.94, evo && (s & 1) ? 1.0 : 0.58, hFade * 0.50, true);
        }
      }

      if (r.brooms && r.brooms.length > 0) {
        for (let i = 0; i < r.brooms.length; i++) {
          const br = r.brooms[i];
          const st = this._resolveWpnTex(A, br.evolved ? 'wpn_broom_evo' : 'wpn_broom', br.evolved ? this.stamps.broom_evo : this.stamps.broom);
          if (!st) continue;
          const sz = br.evolved ? 86 : 74;
          const tilt = (br.angle || 0) + Math.sin(time * 14 + i * 1.7) * 0.16;
          this._setBlend('normal');
          this._drawShadow(br.x, br.y + (br.evolved ? 22 : 18), br.evolved ? 22 : 18, br.evolved ? 9.5 : 8, 0.28);
          if (br.evolved) {
            this._drawGlow(br.x, br.y, 32, '#ffd866', 0.28 * spellAlpha);
            this._setBlend('normal');
          }
          this._drawTexRect(st, br.x, br.y, sz, sz, 0.5, tilt, false, 1, 1, 1, 1, 0, 0, 0, 1, 1, litMode);
        }
      }

      for (let i = 0; i < r.playerProjectiles.length; i++) {
        const pr = r.playerProjectiles[i];
        if (pr.kind === 'boomerang') {
          const evo = pr.level >= 6;
          this._drawRibbon(pr.trail, pr.x, pr.y, evo ? 15 : 10, evo ? '#ff9d3b' : '#7ae8ff', '#ffffff', 0.75 * spellAlpha);
          this._drawGlow(pr.x, pr.y, evo ? 34 : 22, evo ? '#ff9d3b' : '#7ae8ff', 0.40 * spellAlpha);
          this._setBlend('normal');
          const bt = this._resolveWpnTex(A, evo ? 'wpn_boomerang_evo' : 'wpn_boomerang', evo ? this.stamps.boomerang_evo : this.stamps.boomerang);
          const bSz = evo ? 62 : 52;
          this._drawTexRect(bt, pr.x, pr.y, bSz, bSz, 0.5, pr.spin, false, 1, 1, 1, spellAlpha, 0, 0, 0, 1, 1, litMode);
        } else if (pr.kind === 'acorn') {
          if (pr.evolved) {
            // Gniew Pradawnego Dębu: szmaragdowo-złoty żołądź (malowany PNG celuje pod +45°, więc offset -PI/4!)
            this._drawRibbon(pr.trail, pr.x, pr.y, 10, '#78ee5e', '#f0ffc6', 0.74 * spellAlpha);
            this._drawGlow(pr.x, pr.y, 28, '#80f566', 0.52 * spellAlpha);
            this._setBlend('normal');
            const hasEvoSpr = !!(A && isImageReady(A.wpn_acorn_evo));
            const aTex = this._resolveWpnTex(A, 'wpn_acorn_evo', this.stamps.acorn_evo);
            this._drawTexRect(aTex, pr.x, pr.y, 46, 46, 0.5, (pr.angle || 0) - (hasEvoSpr ? Math.PI * 0.25 : 0), false, 1, 1, 1, spellAlpha, 0, 0, 0, 1, 1, litMode);
            lights.push({ x: pr.x, y: pr.y, r: 80, color: '#80f566', intensity: 0.70 });
          } else {
            this._drawRibbon(pr.trail, pr.x, pr.y, 6, '#d9984a', '#ffe8b4', 0.58 * spellAlpha);
            this._setBlend('normal');
            const hasBaseSpr = !!(A && isImageReady(A.wpn_acorn));
            const aTex = this._resolveWpnTex(A, 'wpn_acorn', this.stamps.acorn);
            this._drawTexRect(aTex, pr.x, pr.y, 36, 36, 0.5, (pr.angle || 0) - (hasBaseSpr ? Math.PI * 0.25 : 0), false, 1, 1, 1, spellAlpha, 0, 0, 0, 1, 1, litMode);
          }
        } else if (pr.kind === 'lantern') {
          // Rzut paraboliczny Lampionu: miękki cień na ziemi podkreśla wysokość lotu w 3D!
          const lp = clamp((pr.t || 0) / Math.max(0.01, pr.dur || 0.52), 0, 1);
          const groundY = (pr.startY !== undefined && pr.targetY !== undefined)
            ? (pr.startY + (pr.targetY - pr.startY) * lp)
            : (pr.y + 18);
          const arcScale = 1 - Math.sin(lp * Math.PI) * 0.35;
          this._setBlend('normal');
          this._drawShadow(pr.x, groundY + 4, 18 * arcScale, 10 * arcScale, 0.36 * spellAlpha);
          this._drawGlow(pr.x, pr.y, pr.evolved ? 36 : 26, pr.evolved ? '#ff6a42' : '#ff9a44', 0.54 * spellAlpha);
          this._setBlend('normal');
          const lt = this._resolveWpnTex(A, pr.evolved ? 'wpn_lantern_evo' : 'wpn_lantern', pr.evolved ? this.stamps.lantern_evo : this.stamps.lantern);
          const lSz = pr.evolved ? 56 : 46;
          this._drawTexRect(lt, pr.x, pr.y, lSz, lSz, 0.5, pr.angle * 0.25 + Math.sin(time * 12 + i) * 0.14, false, 1, 1, 1, spellAlpha, 0, 0, 0, 1, 1, litMode);
          this._setBlend('additive');
          this._drawTexRect(this.stamps.sparkle, pr.x, pr.y - 4, 16, 16, 0.5, time * 7 + i, false, 1.0, 0.90, 0.55, 0.72 * spellAlpha, 0, 0, 0, 1, 1);
          lights.push({ x: pr.x, y: pr.y, r: 95, color: '#ff9642', intensity: 0.85 });
        } else if (pr.kind === 'crescent') {
          const evo = Boolean(pr.evolved);
          const lifeA = clamp(pr.life / pr.maxLife, 0, 1) * spellAlpha;
          const sz = Math.max(52, (pr.radius || 32) * 2.55);
          this._setBlend('additive');
          const bx = pr.x - (pr.vx || 0) * 0.032;
          const by = pr.y - (pr.vy || 0) * 0.032;
          if (evo) {
            // Zaćmienie Krwawego Księżyca: szkarłatno-purpurowe ostrze z krwawym echem!
            this._drawGlow(pr.x, pr.y, sz * 0.55, '#ff3660', lifeA * 0.50);
            this._setBlend('additive');
            this._drawTexRect(this.stamps.crescent, bx, by, sz * 0.94, sz * 0.94, 0.5, pr.angle, false, 0.68, 0.10, 0.34, lifeA * 0.52, 0, 0, 0, 1, 1);
            this._drawTexRect(this.stamps.crescent, pr.x, pr.y, sz, sz, 0.5, pr.angle, false, 1.0, 0.28, 0.44, lifeA, 0, 0, 0, 1, 1);
            const gx = pr.x + Math.cos(pr.angle) * (sz * 0.26);
            const gy = pr.y + Math.sin(pr.angle) * (sz * 0.26);
            this._drawTexRect(this.stamps.sparkle, gx, gy, 24, 24, 0.5, time * 6 + i, false, 1.0, 0.72, 0.84, lifeA * 0.96, 0, 0, 0, 1, 1);
            lights.push({ x: pr.x, y: pr.y, r: 100, color: '#ff4268', intensity: 0.80 * lifeA });
          } else {
            this._drawTexRect(this.stamps.crescent, bx, by, sz * 0.94, sz * 0.94, 0.5, pr.angle, false, 0.56, 0.78, 1.0, lifeA * 0.42, 0, 0, 0, 1, 1);
            this._drawTexRect(this.stamps.crescent, pr.x, pr.y, sz, sz, 0.5, pr.angle, false, 0.82, 0.93, 1.0, lifeA, 0, 0, 0, 1, 1);
            const gx = pr.x + Math.cos(pr.angle) * (sz * 0.26);
            const gy = pr.y + Math.sin(pr.angle) * (sz * 0.26);
            this._drawTexRect(this.stamps.sparkle, gx, gy, 20, 20, 0.5, time * 6 + i, false, 0.86, 0.96, 1.0, lifeA * 0.92, 0, 0, 0, 1, 1);
            lights.push({ x: pr.x, y: pr.y, r: 80, color: '#9ed2ff', intensity: 0.65 * lifeA });
          }
        } else if (pr.kind === 'harpNote') {
          if ((pr.delay || 0) > 0) continue;
          const evo = Boolean(pr.evolved);
          const lifeA = clamp(pr.life / Math.min(0.22, pr.maxLife || 0.5), 0, 1) * spellAlpha;
          let nr = 1.0, ng = 0.92, nb = 0.52, hexCol = '#ffe266';
          if (evo) {
            if (pr.colorIdx === 1) { nr = 0.52; ng = 0.96; nb = 1.0; hexCol = '#7ef4ff'; }
            else if (pr.colorIdx === 2) { nr = 0.92; ng = 0.64; nb = 1.0; hexCol = '#e69cff'; }
            else { nr = 1.0; ng = 0.94; nb = 0.64; hexCol = '#ffe878'; }
          } else if (pr.colorIdx === 1) {
            nr = 1.0; ng = 0.98; nb = 0.82; hexCol = '#fff4b0';
          }
          this._drawRibbon(pr.trail, pr.x, pr.y, evo ? 9.5 : 7.5, hexCol, '#ffffff', 0.78 * lifeA);
          this._drawGlow(pr.x, pr.y, evo ? 26 : 21, hexCol, 0.50 * lifeA);
          this._setBlend('additive');
          const nTex = pr.noteType ? this.stamps.note_beamed : this.stamps.note_eighth;
          const nSz = (evo ? 35 : 30) * (0.88 + 0.14 * Math.sin(time * 12 + i));
          const nRot = Math.sin(time * 7.5 + (pr.wavePhase || 0)) * 0.22;
          this._drawTexRect(nTex, pr.x, pr.y, nSz, nSz, 0.5, nRot, false, nr, ng, nb, 0.98 * lifeA, 0, 0, 0, 1, 1);
          this._drawTexRect(this.stamps.sparkle, pr.x + 8, pr.y - 8, 12, 12, 0.5, time * 6 + i, false, nr, ng, nb, 0.72 * lifeA, 0, 0, 0, 1, 1);
        } else if (pr.kind === 'turretBolt') {
          const evo = Boolean(pr.evolved);
          const st = this._resolveWpnTex(A, evo ? 'wpn_turret_bolt_evo' : 'wpn_turret_bolt', evo ? this.stamps.turret_bolt_evo : this.stamps.turret_bolt);
          const sz = Math.max(34, (pr.radius || 10) * (evo ? 3.2 : 3.0));
          this._drawGlow(pr.x, pr.y, sz * 0.65, evo ? '#ffe678' : '#7ef5a8', 0.48 * spellAlpha);
          this._setBlend('normal');
          if (st) {
            this._drawTexRect(st, pr.x, pr.y, sz, sz, 0.5, pr.angle || 0, false, 1, 1, 1, spellAlpha, 0, 0, 0, 1, 1, litMode);
          }
        } else if (pr.kind === 'comet') {
          const col = pr.evolved ? '#ff5c30' : '#ff9848';
          const cRad = pr.radius || 18;
          this._drawRibbon(pr.trail, pr.x, pr.y, cRad * 1.25, col, '#fff4b8', 0.88 * spellAlpha);
          this._drawGlow(pr.x, pr.y, cRad * (pr.evolved ? 3.0 : 2.3), col, 0.72 * spellAlpha);
          this._setBlend('additive');
          const cSz = cRad * (pr.evolved ? 3.2 : 2.6);
          this._drawTexRect(this.stamps.comet_head, pr.x, pr.y, cSz, cSz, 0.5, pr.angle || 0, false, 1.0, pr.evolved ? 0.82 : 0.95, pr.evolved ? 0.68 : 0.82, 0.98 * spellAlpha, 0, 0, 0, 1, 1);
          this._drawTexRect(this.stamps.sparkle, pr.x, pr.y, cRad * 1.9, cRad * 1.9, 0.5, time * 6.5 + i, false, 1, 0.98, 0.86, 0.82 * spellAlpha, 0, 0, 0, 1, 1);
          lights.push({ x: pr.x, y: pr.y, r: pr.evolved ? 135 : 105, color: '#ff9648', intensity: 0.95 });
        } else if (pr.kind === 'solarFlare') {
          // Rozbłysk Korony Słońca: ognista złota kula słoneczna z ogonem!
          const sRad = pr.radius || 16;
          this._drawRibbon(pr.trail, pr.x, pr.y, sRad * 0.95, '#ffbe3b', '#fff9d6', 0.85 * spellAlpha);
          this._drawGlow(pr.x, pr.y, sRad * 2.4, '#ffc848', 0.72 * spellAlpha);
          this._setBlend('additive');
          const sAng = pr.angle !== undefined ? pr.angle : Math.atan2(pr.vy || 0, pr.vx || 1);
          this._drawTexRect(this.stamps.comet_head, pr.x, pr.y, sRad * 2.8, sRad * 2.8, 0.5, sAng, false, 1.0, 0.92, 0.52, 0.96 * spellAlpha, 0, 0, 0, 1, 1);
          lights.push({ x: pr.x, y: pr.y, r: 95, color: '#ffd25a', intensity: 0.85 });
        } else if (pr.kind === 'starShard') {
          // Odłamki Supernowej Gwiazd: wirujące złote pięcioramienne gwiazdki!
          const stSz = Math.max(26, (pr.radius || 12) * 2.3);
          this._drawGlow(pr.x, pr.y, stSz * 0.85, '#ffe47a', 0.56 * spellAlpha);
          this._setBlend('additive');
          this._drawTexRect(this.stamps.star5, pr.x, pr.y, stSz, stSz, 0.5, time * 7.5 + i * 1.3, false, 1.0, 0.95, 0.70, 0.96 * spellAlpha, 0, 0, 0, 1, 1);
        } else if (pr.kind === 'cyclonePetal') {
          // Cyklon Czterech Pór Roku: malowane płatki w barwach 4 pór roku (wiosna, lato, jesień, zima)!
          const seasonIdx = (Math.abs(Math.round((pr.angle || i) * 7)) + i) & 3;
          const sCols = [
            [1.0, 0.56, 0.78], // wiosna (róż wiśni)
            [0.38, 0.94, 0.52], // lato (szmaragd)
            [1.0, 0.64, 0.22], // jesień (bursztyn)
            [0.52, 0.90, 1.0]  // zima (lodowy błękit)
          ];
          const sc = sCols[seasonIdx];
          this._drawGlow(pr.x, pr.y, 22, seasonIdx === 0 ? '#ff88b8' : seasonIdx === 1 ? '#68f080' : seasonIdx === 2 ? '#ffa040' : '#7ae8ff', 0.34 * spellAlpha);
          this._setBlend('normal');
          const pTex = this.stamps.cyclone_petal || this.stamps.leaf;
          this._drawTexRect(pTex, pr.x, pr.y, 38, 32, 0.5, time * 9.5 + i * 1.4, false, sc[0], sc[1], sc[2], 0.98 * spellAlpha, 0, 0, 0, 1, 1);
        } else if (pr.kind === 'duck') {
          const st = this._resolveWpnTex(A, pr.evolved ? 'wpn_duck_evo' : 'wpn_duck', pr.evolved ? this.stamps.duck_evo : this.stamps.duck);
          const sz = Math.max(46, (pr.radius || 17) * (pr.evolved ? 3.1 : 2.85));
          const flipX = (pr.vx || 1) < 0;
          const wob = Math.sin(pr.wobble || time * 13) * 0.16;
          this._setBlend('normal');
          this._drawShadow(pr.x, pr.y + sz * 0.34, sz * 0.32, sz * 0.14, 0.28);
          if (pr.panBoosted) {
            this._drawGlow(pr.x, pr.y, sz * 0.74, '#ff8e2b', 0.65);
          }
          this._setBlend('normal');
          if (st) this._drawTexRect(st, pr.x, pr.y, sz, sz, 0.5, wob, flipX, 1, 1, 1, 1, 0, 0, 0, 1, 1, litMode);
        } else if (pr.kind === 'slipper') {
          const st = this._resolveWpnTex(A, pr.evolved ? 'wpn_slipper_evo' : 'wpn_slipper', pr.evolved ? this.stamps.slipper_evo : this.stamps.slipper);
          const sz = Math.max(46, (pr.radius || 18) * 2.75);
          this._setBlend('normal');
          this._drawShadow(pr.x, pr.y + sz * 0.30, sz * 0.28, sz * 0.12, 0.25);
          this._drawGlow(pr.x, pr.y, sz * (pr.evolved ? 0.65 : 0.48), pr.evolved ? '#ffe266' : '#ffd8a8', (pr.evolved ? 0.44 : 0.20) * spellAlpha);
          this._setBlend('normal');
          if (st) this._drawTexRect(st, pr.x, pr.y, sz, sz, 0.5, pr.spin || 0, false, 1, 1, 1, 1, 0, 0, 0, 1, 1, litMode);
        } else if (pr.kind === 'puffball') {
          const st = this._resolveWpnTex(A, pr.evolved ? 'wpn_puffball_evo' : 'wpn_puffball', pr.evolved ? this.stamps.puffball_evo : this.stamps.puffball);
          const hopFrac = clamp(1 - (pr.hopTimer || 0) / Math.max(0.05, pr.hopDur || 0.42), 0, 1);
          const hopY = Math.sin(hopFrac * Math.PI) * 28;
          const sz = Math.max(44, (pr.radius || 15) * 2.90);
          const shSc = clamp(1 - hopY / 58, 0.45, 1);
          this._setBlend('normal');
          this._drawShadow(pr.x, pr.y + 10, sz * 0.34 * shSc, sz * 0.15 * shSc, 0.34);
          if (st) this._drawTexRect(st, pr.x, pr.y - hopY, sz, sz, 0.5, Math.sin(hopFrac * TAU) * 0.14, false, 1, 1, 1, 1, 0, 0, 0, 1, 1, litMode);
        } else if (pr.kind === 'deflected') {
          const sz = Math.max(36, (pr.radius || 13) * 2.85);
          this._drawGlow(pr.x, pr.y, sz * 0.75, '#ffe866', 0.65);
          this._setBlend('normal');
          if (this.stamps.deflected) {
            this._drawTexRect(this.stamps.deflected, pr.x, pr.y, sz, sz, 0.5, pr.angle || 0, false, 1, 1, 1, 1, 0, 0, 0, 1, 1);
          }
        } else {
          this._drawCircleSDF(pr.x, pr.y, pr.radius * 0.72, pr.radius * 0.72, 1.0, 0.91, 0.47, spellAlpha, 0, true);
          this._drawCircleSDF(pr.x, pr.y, pr.radius * 0.34, pr.radius * 0.34, 1, 1, 1, spellAlpha, 0, true);
        }
      }

      for (let i = 0; i < r.starfalls.length; i++) {
        const sf = r.starfalls[i];
        if (!sf.impacted) {
          // Spadająca Gwiazda: płonąca pięcioramienna gwiazda z ogonem komety lecąca z nieba prosto w cel!
          const p = clamp(sf.t / Math.max(0.01, sf.delay || 0.65), 0, 1);
          const ease = p * p;
          const sx = sf.x + 215 * (1 - ease);
          const sy = sf.y - 375 * (1 - ease);
          const tailX = sx + 66;
          const tailY = sy - 115;
          const sc = sf.evolved ? [0.90, 0.66, 1.0] : [1.0, 0.86, 0.42];
          this._drawEnergyLine(tailX, tailY, sx, sy, sf.evolved ? 28 : 22, sc[0], sc[1], sc[2], (0.72 + 0.26 * p) * spellAlpha);
          this._drawGlow(sx, sy, sf.evolved ? 48 : 38, sf.evolved ? '#d4a6ff' : '#ffe47a', 0.62 * spellAlpha);
          this._setBlend('additive');
          const headSz = (sf.evolved ? 56 : 46) * (0.85 + 0.25 * p);
          this._drawTexRect(this.stamps.star5, sx, sy, headSz, headSz, 0.5, time * 8.5 + i, false, 1.0, 0.96, sf.evolved ? 1.0 : 0.78, 0.96 * spellAlpha, 0, 0, 0, 1, 1);
          lights.push({ x: sx, y: sy, r: 120, color: sf.evolved ? '#d4a6ff' : '#ffe47a', intensity: 0.95 });
        } else {
          // Uderzenie Spadającej Gwiazdy / Deszczu Supernowej: złota fala + wyraźna pięcioramienna gwiazda + rozbłysk 6 gwiazdek!
          const p = clamp(sf.t / sf.impactDur, 0, 1);
          const inv = 1 - p;
          const rad = sf.radius * (0.35 + 0.75 * p);
          this._drawGlow(sf.x, sf.y, rad * 1.25, sf.evolved ? '#c892ff' : '#ffd866', inv * 0.46 * spellAlpha);
          this._drawCircleSDF(sf.x, sf.y, rad, rad, 1.0, 0.92, 0.56, inv * 0.86 * spellAlpha, 0.86, true);
          if (sf.evolved) {
            this._drawCircleSDF(sf.x, sf.y, rad * 0.76, rad * 0.76, 0.84, 0.62, 1.0, inv * 0.72 * spellAlpha, 0.88, true);
          }
          this._setBlend('additive');
          this._drawTexRect(this.stamps.star5, sf.x, sf.y, rad * 1.32, rad * 1.32, 0.5, p * 3.4 + i, false, 1.0, 0.94, sf.evolved ? 0.92 : 0.70, inv * 0.88 * spellAlpha, 0, 0, 0, 1, 1);
          for (let k = 0; k < 6; k++) {
            const ang = (k / 6) * TAU + p * 1.1 + i * 0.4;
            const gx = sf.x + Math.cos(ang) * rad * (0.58 + 0.62 * p);
            const gy = sf.y + Math.sin(ang) * rad * (0.58 + 0.62 * p) - p * 18;
            const gSz = (sf.evolved ? 28 : 23) * inv + 7;
            this._drawTexRect(this.stamps.star5, gx, gy, gSz, gSz, 0.5, -time * 6 + k, false, 1.0, k % 2 && sf.evolved ? 0.76 : 0.94, sf.evolved ? 1.0 : 0.68, inv * 0.92 * spellAlpha, 0, 0, 0, 1, 1);
          }
          lights.push({ x: sf.x, y: sf.y, r: sf.radius * 1.55, color: sf.evolved ? '#d8a8ff' : '#ffe47a', intensity: 1.05 * inv });
          pushWave(sf.x, sf.y, rad, 0.015 * inv);
        }
      }

      for (let i = 0; i < r.lightningBolts.length; i++) {
        const b = r.lightningBolts[i];
        const pts = b.points;
        if (!pts || pts.length < 2) continue;
        const a = clamp(b.alpha || 0, 0, 1) * spellAlpha;
        const evo = Boolean(b.evolved);
        const br = evo ? 0.76 : 0.36;
        const bg = evo ? 0.48 : 0.88;
        const bb = 1.0;
        const lCol = evo ? '#c88cff' : '#6ae8ff';
        const bw = (qL >= 2 ? 11.5 : 9.5) * (evo ? 1.15 : 1.0);
        for (let k = 0; k < pts.length - 1; k++) {
          this._drawJaggedBolt(pts[k].x, pts[k].y, pts[k + 1].x, pts[k + 1].y, bw, br, bg, bb, a, i * 19 + k * 7, true);
          // Electric impact flash + dynamic light at each chained target node so bolts blaze at night!
          const nx = pts[k + 1].x;
          const ny = pts[k + 1].y;
          this._drawGlow(nx, ny, evo ? 38 : 30, lCol, a * 0.52);
          this._setBlend('additive');
          const fSz = (evo ? 40 : 32) * (0.7 + 0.3 * a);
          this._drawTexRect(this.stamps.sparkle, nx, ny, fSz, fSz, 0.5, time * 14 + k, false, evo ? 0.92 : 0.76, evo ? 0.80 : 0.96, 1.0, a * 0.96, 0, 0, 0, 1, 1);
          lights.push({ x: nx, y: ny, r: 155, color: lCol, intensity: 1.15 * a });
        }
        lights.push({ x: pts[0].x, y: pts[0].y, r: 120, color: lCol, intensity: 0.95 * a });
      }

      if (r.prismBeams) {
        for (let i = 0; i < r.prismBeams.length; i++) {
          const pb = r.prismBeams[i];
          const a = clamp(pb.alpha || 0, 0, 1) * spellAlpha;
          if (a <= 0.01) continue;
          const w = Math.max(18, (pb.width || 24) * (pb.evolved ? 1.55 : 1.35)) * (0.72 + 0.28 * a);
          const ang = Math.atan2(pb.y2 - pb.y1, pb.x2 - pb.x1);
          // Always draw true 7-color Rainbow Dispersion across beam width on Low, Medium & Ultra!
          this._drawPrismaticBeamQuad(pb.x1, pb.y1, pb.x2, pb.y2, w * 1.32, 1.0, 1.0, 1.0, a * 0.96);
          // Faceted glass crystal prism triangle at beam origin (normal blend so glass facets read crisply!)
          this._setBlend('normal');
          const prSz = Math.max(30, w * 1.18);
          this._drawTexRect(this.stamps.crystal_prism, pb.x1, pb.y1, prSz, prSz, 0.5, ang, false, 1, 1, 1, Math.min(1, a * 1.15), 0, 0, 0, 1, 1);
          // Crisp tinted spectral tip sparkle (NOT white blowout!)
          this._setBlend('additive');
          this._drawTexRect(this.stamps.sparkle, pb.x2, pb.y2, w * 1.35, w * 1.35, 0.5, -time * 5.2 + i, false, 1.0, 0.88, 0.34, a * 0.65, 0, 0, 0, 1, 1);
          this._drawTexRect(this.stamps.sparkle, pb.x2, pb.y2, w * 0.92, w * 0.92, 0.5, time * 6.8 + i, false, 0.72, 0.36, 1.0, a * 0.62, 0, 0, 0, 1, 1);
          // Gentle spectral night-lighting (low enough so Ultra Bloom NEVER bleaches the 7 colors white!)
          const mx = (pb.x1 + pb.x2) * 0.5;
          const my = (pb.y1 + pb.y2) * 0.5;
          lights.push({ x: pb.x1, y: pb.y1, r: 105, color: '#8ce8ff', intensity: 0.42 * a });
          lights.push({ x: mx, y: my, r: 120, color: '#c8a8ff', intensity: 0.36 * a });
          lights.push({ x: pb.x2, y: pb.y2, r: 110, color: '#ffd670', intensity: 0.46 * a });
        }
      }

      // Painterly Studio Ghibli Fox Melee Weapons (Lisie Pazurki / Furia Pazurów / Zamach Ogonem / Taniec 9 Ogonów / Patelnia / Złoty Wok)
      if (r.meleeSlashes && r.meleeSlashes.length > 0) {
        for (let i = 0; i < r.meleeSlashes.length; i++) {
          const ms = r.meleeSlashes[i];
          if (ms.t < 0 || !ms.dur) continue;
          const p = clamp(ms.t / ms.dur, 0, 1);
          if (p >= 1) continue;
          const frame = Math.min(5, Math.floor(p * 6));
          const u0 = frame / 6;
          const u1 = (frame + 1) / 6;
          const v0 = ms.flip ? 1 : 0;
          const v1 = ms.flip ? 0 : 1;

          if (ms.kind === 'claw') {
            const aw = ms.arcWidth || 0.68;
            const range = ms.range || 102;
            const ang = ms.angle || 0;
            const cKey = ms.evolved ? 'wpn_claw_slash_evo' : 'wpn_claw_slash';
            if (A && isImageReady(A[cKey])) {
              const tex = this._resolveWpnTex(A, cKey, null);
              const easeOut = 1 - Math.pow(1 - p, 2.5);
              const fade = (p < 0.14 ? (p / 0.14) : Math.pow(1 - (p - 0.14) / 0.86, 1.35)) * spellAlpha;
              const fwd = range * (0.36 + 0.22 * easeOut);
              const w = range * (0.94 + 0.34 * easeOut);
              const h = range * clamp(0.68 + aw * 0.34, 0.88, 1.48);
              const gx = ms.x + Math.cos(ang) * fwd;
              const gy = ms.y + Math.sin(ang) * fwd;
              if (ms.evolved) {
                this._drawGlow(gx, gy, range * 0.58, '#ff5268', fade * 0.42);
                lights.push({ x: gx, y: gy, r: range * 0.85, color: '#ff6e52', intensity: 0.58 * fade });
              } else {
                this._drawGlow(gx, gy, range * 0.42, '#ffe4a8', fade * 0.22);
              }
              this._setBlend('normal');
              // Wide higher-level arcs (1.4..2.45 rad) fan out with 2 soft side slash layers flanking the main strike
              if (aw > 1.30) {
                const spread = aw * 0.24;
                const fanA = fade * clamp((aw - 1.25) / 0.85, 0.32, 0.76);
                for (let side = -1; side <= 1; side += 2) {
                  const sAng = ang + side * spread;
                  const sx = ms.x + Math.cos(sAng) * (fwd * 0.96);
                  const sy = ms.y + Math.sin(sAng) * (fwd * 0.96);
                  const sv0 = side > 0 ? v1 : v0;
                  const sv1 = side > 0 ? v0 : v1;
                  this._drawTexRect(tex, sx, sy, w * 0.90, h * 0.86, 0.5, sAng, true, 1, 1, 1, fanA, 0, 0, sv0, 1, sv1, 0);
                }
              }
              this._drawTexRect(tex, gx, gy, w, h, 0.5, ang, true, 1, 1, 1, fade, 0, 0, v0, 1, v1, 0);
            } else {
              const tex = ms.evolved
                ? this.stamps.claw_evo_strip
                : (aw <= 1.15 ? this.stamps.claw_strip_s : (aw <= 1.95 ? this.stamps.claw_strip_m : this.stamps.claw_strip_l));
              const sz = range * 1.24;
              const ox = ms.x + Math.cos(ang) * (range * 0.42);
              const oy = ms.y + Math.sin(ang) * (range * 0.42);
              this._setBlend('normal');
              this._drawTexRect(tex, ox, oy, sz, sz, 0.5, ang, false, 1, 1, 1, 1.0, 0, u0, v0, u1, v1);
            }
          } else if (ms.kind === 'tail') {
            const ar = clamp(ms.arcRad || ms.arcWidth || 1.05, 0.6, TAU);
            const rad = ms.radius || ms.range || 98;
            const tKey = ms.evolved ? 'wpn_tail_sweep_evo' : 'wpn_tail_sweep';
            // Dla Liska naturalna ruda kita; dla pozostałych zwierząt eteryczny duchowy tint z palety bohatera (Kita Ducha Lisicy)!
            const isFoxHero = !r.fox || r.fox.id === 'star';
            const heroPal = r.foxPalette || (r.fox && r.fox.palette) || {};
            let tR = 1, tG = 1, tB = 1, tailMode = litMode, tailAlphaMult = 1.0;
            let glowHex = '#ffa83e';
            let swRgb = [1.0, 0.84, 0.52];
            if (!isFoxHero) {
              const fRgb = getColorRGB(heroPal.fur || '#d8c8b8');
              const aRgb = getColorRGB(heroPal.accent || heroPal.lightColor || '#c8e4ff');
              tR = clamp(fRgb[0] * 0.44 + aRgb[0] * 0.56, 0.25, 1.0);
              tG = clamp(fRgb[1] * 0.44 + aRgb[1] * 0.56, 0.25, 1.0);
              tB = clamp(fRgb[2] * 0.44 + aRgb[2] * 0.56, 0.25, 1.0);
              tailMode = 9;
              tailAlphaMult = 0.88;
              glowHex = heroPal.accent || heroPal.lightColor || '#c8e4ff';
              swRgb = [clamp(aRgb[0] * 0.7 + 0.3, 0, 1), clamp(aRgb[1] * 0.7 + 0.3, 0, 1), clamp(aRgb[2] * 0.7 + 0.3, 0, 1)];
            }
            if (A && isImageReady(A[tKey])) {
              const tex = this._resolveWpnTex(A, tKey, null);
              if (ms.evolved) {
                // Taniec Dziewięciu Kitsune: dynamicznie wirujący wir 9 puszystych ogonów z poświatą!
                const fade = (p < 0.15 ? (p / 0.15) : (p > 0.70 ? (1 - p) / 0.30 : 1.0)) * spellAlpha;
                const pop = 0.80 + 0.24 * Math.sin(Math.min(1, p * 1.35) * Math.PI * 0.5) + 0.06 * p;
                const sz = rad * 2.15 * pop;
                const dirSpin = ms.flip ? 1 : -1;
                const spinRot = (ms.angle || 0) + dirSpin * (0.25 + p * TAU * 0.92);
                this._drawGlow(ms.x, ms.y, rad * 1.12, glowHex, fade * 0.40);
                this._drawCircleSDF(ms.x, ms.y, rad * 0.98 * pop, rad * 0.98 * pop, swRgb[0], swRgb[1], swRgb[2], fade * 0.42, 0.90, true);
                this._setBlend('normal');
                if (p < 0.72) {
                  this._drawTexRect(tex, ms.x, ms.y, sz * 0.80, sz * 0.80, 0.5, spinRot - dirSpin * 0.36, !!ms.flip, tR, tG, tB, fade * 0.28 * tailAlphaMult, 0, 0, 0, 1, 1, tailMode);
                }
                this._drawTexRect(tex, ms.x, ms.y, sz, sz, 0.5, spinRot, !!ms.flip, tR, tG, tB, fade * tailAlphaMult, 0, 0, 0, 1, 1, tailMode);
                lights.push({ x: ms.x, y: ms.y, r: rad * 1.2, color: glowHex, intensity: 0.56 * fade });
              } else {
                // Bazowa Kita Ducha Lisicy: puszysty malowany ogon zamiatający po orbicie przez faktyczny arcRad (60° Lv1 -> 330° Lv5)!
                const ease = 1 - Math.pow(1 - p, 2.1);
                const fade = (p < 0.14 ? (p / 0.14) : (p > 0.72 ? (1 - p) / 0.28 : 1.0)) * spellAlpha;
                const dir = ms.flip ? 1 : -1;
                const startAng = (ms.angle || 0) - dir * ar * 0.5;
                const curAng = startAng + dir * ar * ease;
                const trailSpan = Math.min(ar * ease, Math.min(ar * 0.92, 3.8));
                const trailStart = curAng - dir * trailSpan;
                this._drawArcSwoosh(ms.x, ms.y, rad * 0.76, rad * 0.24, trailStart, curAng, isFoxHero ? 1.0 : swRgb[0], isFoxHero ? 0.96 : swRgb[1], isFoxHero ? 0.85 : swRgb[2], fade * 0.50, false);
                this._drawArcSwoosh(ms.x, ms.y, rad * 0.95, rad * 0.06, trailStart, curAng, swRgb[0], swRgb[1], swRgb[2], fade * 0.58, false);
                const orbitR = rad * 0.56;
                const tailSz = clamp(rad * (0.98 + clamp(ar / TAU, 0, 1) * 0.22), 88, 224);
                const flipX = !!ms.flip;
                const rotOff = flipX ? (-Math.PI * 0.75) : (-Math.PI * 0.25);
                if (!isFoxHero) {
                  this._drawGlow(ms.x + Math.cos(curAng) * orbitR, ms.y + Math.sin(curAng) * orbitR, tailSz * 0.42, glowHex, fade * 0.24);
                }
                this._setBlend('normal');
                if (ar > 2.4 && p > 0.12 && p < 0.84) {
                  const echoAng = curAng - dir * 0.42;
                  this._drawTexRect(tex, ms.x + Math.cos(echoAng) * orbitR, ms.y + Math.sin(echoAng) * orbitR, tailSz * 0.94, tailSz * 0.94, 0.5, echoAng + rotOff, flipX, tR, tG, tB, fade * 0.30 * tailAlphaMult, 0, 0, 0, 1, 1, tailMode);
                }
                this._drawTexRect(tex, ms.x + Math.cos(curAng) * orbitR, ms.y + Math.sin(curAng) * orbitR, tailSz, tailSz, 0.5, curAng + rotOff, flipX, tR, tG, tB, fade * tailAlphaMult, 0, 0, 0, 1, 1, tailMode);
              }
            } else {
              const tex = ms.evolved
                ? this.stamps.tail_evo_strip
                : (ar <= 1.90 ? this.stamps.tail_strip_s : (ar <= 4.30 ? this.stamps.tail_strip_m : this.stamps.tail_strip_l));
              const sz = rad * 2.18;
              this._setBlend('normal');
              this._drawTexRect(tex, ms.x, ms.y, sz, sz, 0.5, ms.angle || 0, false, tR, tG, tB, tailAlphaMult, 0, u0, v0, u1, v1, isFoxHero ? 0 : 9);
            }
          } else if (ms.kind === 'skillet') {
            const range = ms.range || 102;
            const sKey = ms.evolved ? 'wpn_wok' : 'wpn_skillet';
            if (A && isImageReady(A[sKey])) {
              // Żeliwna Patelnia / Złoty Wok: dynamiczny zamach przez realny ms.arcWidth + v-flip zależny od Math.cos(curAng)<0 (czasza nigdy do góry dnem!)
              const tex = this._resolveWpnTex(A, sKey, null);
              const arcW = clamp(ms.arcWidth || (ms.evolved ? TAU : 1.45), 0.6, TAU);
              const ease = 1 - Math.pow(1 - p, 2.2);
              const fade = p < 0.12 ? (p / 0.12) : (p > 0.74 ? (1 - p) / 0.26 : 1.0);
              const dir = ms.flip ? -1 : 1;
              const startAng = (ms.angle || 0) - dir * arcW * 0.5;
              const curAng = startAng + dir * arcW * ease;
              const trailSpan = Math.min(arcW * ease, Math.min(arcW * 0.88, 3.1));
              const trailStart = curAng - dir * trailSpan;
              const trailA = (1 - Math.pow(p, 1.7)) * (ms.evolved ? 0.68 : 0.58) * spellAlpha;
              if (ms.evolved) {
                this._drawArcSwoosh(ms.x, ms.y, range * 0.76, range * 0.26, trailStart, curAng, 1.0, 0.82, 0.34, trailA, true);
                this._drawArcSwoosh(ms.x, ms.y, range * 0.95, range * 0.065, trailStart, curAng, 1.0, 0.95, 0.68, trailA * 0.95, true);
              } else {
                this._drawArcSwoosh(ms.x, ms.y, range * 0.76, range * 0.25, trailStart, curAng, 0.88, 0.92, 0.98, trailA, false);
                this._drawArcSwoosh(ms.x, ms.y, range * 0.95, range * 0.06, trailStart, curAng, 1.0, 0.98, 0.92, trailA * 0.95, false);
              }
              // Rozmiar patelni WebGL == Canvas 2D!
              const panSz = Math.max(ms.evolved ? 74 : 64, range * (ms.evolved ? 0.68 : 0.62));
              const pivotDist = range * 0.60;
              const px = ms.x + Math.cos(curAng) * pivotDist;
              const py = ms.y + Math.sin(curAng) * pivotDist;
              if (ms.evolved) {
                const bx = ms.x + Math.cos(curAng) * (range * 0.74);
                const by = ms.y + Math.sin(curAng) * (range * 0.74);
                this._drawGlow(bx, by, range * 0.36, '#ffd858', fade * 0.42 * spellAlpha);
                lights.push({ x: bx, y: by, r: range * 0.78, color: '#ffe078', intensity: 0.62 * fade });
              }
              const flipPanV = Math.cos(curAng) < 0;
              const pv0 = flipPanV ? 1 : 0;
              const pv1 = flipPanV ? 0 : 1;
              this._setBlend('normal');
              this._drawTexRect(tex, px, py, panSz, panSz, 0.5, curAng, false, 1, 1, 1, fade, 0, 0, pv0, 1, pv1, litMode);
            } else {
              const tex = ms.evolved ? this.stamps.wok_strip : this.stamps.skillet_strip;
              if (tex) {
                const sz = range * 2.15;
                this._setBlend('normal');
                this._drawTexRect(tex, ms.x, ms.y, sz, sz, 0.5, ms.angle || 0, false, 1, 1, 1, 1.0, 0, u0, v0, u1, v1);
              }
            }
          }
        }
      }

      // Enemy projectiles (all 8 unclipped 64x64 stamps: orb, thorn, frost, star, spore, crystal, feather, acorn!)
      this._setBlend('normal');
      for (let i = 0; i < r.enemyProjectiles.length; i++) {
        const ep = r.enemyProjectiles[i];
        if (ep.x < worldLeft || ep.x > worldRight || ep.y < worldTop || ep.y > worldBottom) continue;
        const st = this.stamps['ep_' + ep.kind] || this.stamps.ep_orb;
        const sz = Math.max(36, (ep.r || 9) * 4.6);
        this._drawTexRect(st, ep.x, ep.y, sz, sz, 0.5, ep.angle || 0, false, 1, 1, 1, 1, 0, 0, 0, 1, 1);
      }

      for (let i = 0; i < r.coverSparks.length; i++) {
        const cs = r.coverSparks[i];
        const p = clamp(cs.t / cs.dur, 0, 1);
        this._drawCircleSDF(cs.x, cs.y, 6 + p * 22, 6 + p * 22, 1.0, 0.94, 0.72, (1 - p) * 0.82, 0.72, true);
      }

      if (r.phoenixAnim) {
        const p = clamp(r.phoenixAnim.t / r.phoenixAnim.dur, 0, 1);
        const inv = 1 - p;
        this._drawGlow(r.phoenixAnim.x, r.phoenixAnim.y, 120 + p * 220, '#ffaa44', inv * 0.9);
        this._drawCircleSDF(r.phoenixAnim.x, r.phoenixAnim.y, 60 + p * 240, 60 + p * 240, 1.0, 0.82, 0.36, inv * 0.85, 0.86, true);
        lights.push({ x: r.phoenixAnim.x, y: r.phoenixAnim.y, r: 340, color: '#ffaa44', intensity: 1.4 * inv });
        pushWave(r.phoenixAnim.x, r.phoenixAnim.y, 60 + p * 260, 0.024 * inv);
      }

      // Pass 4A: Physical non-glowing particles (dust puffs, claw chips, swirling leaves, acorn splinters) in NORMAL blend!
      this._setBlend('normal');
      for (let i = 0; i < r.particles.length; i++) {
        const pt = r.particles[i];
        const k = pt.kind;
        if (k !== 'dust_puff' && k !== 'claw_chip' && k !== 'leaf_chip' && k !== 'shell_chip') continue;
        const a = clamp(pt.life / pt.maxLife, 0, 1);
        const rgb = getColorRGB(pt.color);
        if (k === 'dust_puff') {
          const dSz = pt.size * (1.25 + (1 - a) * 1.45);
          this._drawTexRect(this.stamps.dust_puff, pt.x, pt.y, dSz, dSz, 0.5, pt.rot || 0, false, rgb[0], rgb[1], rgb[2], a * 0.86, 0, 0, 0, 1, 1);
        } else if (k === 'leaf_chip') {
          const lSz = pt.size * (1.75 + 0.35 * a);
          this._drawTexRect(this.stamps.leaf, pt.x, pt.y, lSz, lSz * 0.78, 0.5, pt.rot || 0, false, rgb[0], rgb[1], rgb[2], Math.min(1, a * 1.4), 0, 0, 0, 1, 1);
        } else {
          // claw_chip / shell_chip
          const cSz = pt.size * (1.35 + 0.45 * a);
          this._drawTexRect(this.stamps.phys_chip, pt.x, pt.y, cSz, cSz, 0.5, pt.rot || 0, false, rgb[0], rgb[1], rgb[2], Math.min(1, a * 1.45), 0, 0, 0, 1, 1);
        }
      }

      // Pass 4B: Magical light particles & glowing Harp musical notes in ONE additive WebGL2 batch!
      this._setBlend('additive');
      for (let i = 0; i < r.particles.length; i++) {
        const pt = r.particles[i];
        const k = pt.kind;
        if (k === 'dust_puff' || k === 'claw_chip' || k === 'leaf_chip' || k === 'shell_chip') continue;
        const a = clamp(pt.life / pt.maxLife, 0, 1);
        const rgb = getColorRGB(pt.color);
        if (k === 'note') {
          const nTex = pt.noteType ? this.stamps.note_beamed : this.stamps.note_eighth;
          const nSz = pt.size * (0.76 + 0.34 * Math.sin(a * Math.PI));
          const nRot = Math.sin(time * 5.2 + (pt.phase || 0)) * 0.24;
          const fade = Math.min(1, a * 2.2) * spellAlpha;
          this._drawTexRect(nTex, pt.x, pt.y, nSz, nSz, 0.5, nRot, false, rgb[0], rgb[1], rgb[2], fade * 0.95, 0, 0, 0, 1, 1);
        } else {
          const rad = pt.size * (0.4 + 0.6 * a) * 1.35;
          this._drawCircleSDF(pt.x, pt.y, rad, rad, rgb[0], rgb[1], rgb[2], a * 0.92, -1.6, true);
        }
      }

      this._setGlowDim(1);
      // ---- PASS 5: GPU 1/3-SCALE MULTIPLY LIGHTING + BLOOM FBO + GOD RAYS + MOTES ----
      if (helpers) {
        this._renderLightingFBO(W, H, camX, camY, time, dayProgress, bossActive, biome, lights, helpers);
      }

      // ---- PASS 5.5 (ULTRA ONLY): CINEMATIC GAUSSIAN BLOOM + SHOCKWAVE REFRACTION + GHIBLI GRADING ----
      if (usePost) {
        const hpRatio = pl.maxHp > 0 ? (pl.hp / pl.maxHp) : 1;
        let lowHp = hpRatio < 0.28 ? clamp((0.28 - hpRatio) / 0.24, 0, 1) : 0;
        if (r.dyingAnim) {
          lowHp = clamp(1.0 - r.dyingAnim.t / 1.45, 0.35, 1.0);
        }
        this._renderPostProcess(W, H, time, dayProgress, bossActive, frostFreeze, lowHp, waveCount);
      }

      // ---- PASS 6: FLOATING DAMAGE NUMBERS (Razor-Sharp AFTER Post-FX!) ----
      this._bindTarget(null, W, H, W * 0.5 - camX, H * 0.5 - camY);
      this._setBlend('normal');
      for (let i = 0; i < r.floatTexts.length; i++) {
        const ft = r.floatTexts[i];
        const a = clamp(ft.life / ft.maxLife, 0, 1);
        const gInfo = this._getTextGlyph(ft.text, ft.color, 15 * (ft.scale || 1));
        this._drawTexRect(this.textAtlasTex, ft.x, ft.y, gInfo.w, gInfo.h, 0.5, 0, false, 1, 1, 1, a, 0, gInfo.u0, gInfo.v0, gInfo.u1, gInfo.v1);
      }

      // ---- PASS 7: SCREEN-SPACE ZONE TINT, EDGE INDICATORS & VIRTUAL JOYSTICK ----
      this._bindTarget(null, W, H, 0, 0);
      this._renderZoneTintGL(engine, vfx, W, H, biome);
      this._renderEdgeIndicatorsGL(r, engine.assets, W, H, camX, camY);
      this._renderJoystickGL(engine.pointer);

      this._flush();
    }

    _fitSize(img, targetMax) {
      if (!isImageReady(img)) return { w: targetMax, h: targetMax };
      const nw = img.naturalWidth;
      const nh = img.naturalHeight;
      if (nw >= nh) return { w: targetMax, h: Math.round(targetMax * (nh / nw)) };
      return { w: Math.round(targetMax * (nw / nh)), h: targetMax };
    }

    _drawBiomeYItemGL(item) {
      const { sub, img, x, y, w, h, flipX } = item;
      const rimMode = this.qLevel >= 1 ? 1 : 0;
      if (sub === 'wall_h') {
        this._drawShadow(x, y - 14, w * 0.48, 28, 0.30);
        this._drawCastShadow(x, y - 10, w * 0.44, 24, 0.28, 1.35);
        if (isImageReady(img)) {
          this._setBlend('normal');
          this._drawTexRect(this._getImgTex(img, false), x, y, w, h, 1.0, 0, !!flipX, 1, 1, 1, 1, 0, 0, 0, 1, 1, rimMode);
        }
      } else if (sub === 'wall_v') {
        this._drawShadow(x + 4, y, w * 0.38, h * 0.47, 0.28);
        this._drawCastShadow(x + 4, y + 6, w * 0.36, h * 0.42, 0.24, 1.25);
        if (isImageReady(img)) {
          this._setBlend('normal');
          this._drawTexRect(this._getImgTex(img, false), x, y, w, h, 0.5, 0, !!flipX, 1, 1, 1, 1, 0, 0, 0, 1, 1, rimMode);
        }
      } else if (sub === 'pillar') {
        this._drawShadow(x, y - 8, w * 0.44, 18, 0.34);
        this._drawCastShadow(x, y - 4, w * 0.42, 20, 0.32, 1.55);
        if (isImageReady(img)) {
          this._setBlend('normal');
          this._drawTexRect(this._getImgTex(img, false), x, y, w, h, 1.0, 0, !!flipX, 1, 1, 1, 1, 0, 0, 0, 1, 1, rimMode);
          this._queueGlow(x, y - h * 0.84, 34, '#ffca68', 0.38);
        }
      }
    }

    _drawPropGL(prop, A, PROP_SPECS, time, alpha) {
      const type = prop.type || 'fern';
      const spec = PROP_SPECS[type] || PROP_SPECS.fern;
      if (!spec) return;
      const x = prop.x || 0;
      const y = prop.y || 0;
      const s = prop.scale !== undefined ? prop.scale : 1;
      const seed = prop.seed !== undefined ? prop.seed : (x * 0.013 + y * 0.017);
      const img = A[spec.key];
      let drawW = (prop.w || spec.w) * s;
      let drawH = (prop.h || spec.h) * s;
      if (spec.fitAspect && isImageReady(img) && !prop.w && !prop.h) {
        const scFit = Math.min(spec.w / img.naturalWidth, spec.h / img.naturalHeight);
        drawW = img.naturalWidth * scFit * s;
        drawH = img.naturalHeight * scFit * s;
      }

      const isTall = type === 'tree' || type === 'autumn_tree' || type === 'frost_pine' || type === 'sky_tree';
      const isFoliage = isTall || type === 'fern' || type === 'sky_blossoms' || type === 'mushrooms' || type === 'crystal_mushrooms';
      const isFlatGround = type === 'pond' || type === 'puddle' || type === 'frost_pond' || type === 'crystal_pool' || type === 'sky_pool' || type === 'pool' || type === 'water_pond';

      if (spec.shadowR > 0) {
        const rx = spec.shadowR * s;
        this._drawShadow(x, y, rx, rx * (isTall ? 0.38 : 0.44), (isTall ? 0.38 : 0.30) * alpha);
        if (this.qLevel >= 1 && !isFlatGround) {
          if (isTall) {
            this._drawCastShadow(x, y, rx * 1.08, rx * 0.45, 0.35 * alpha, 1.85);
          } else if (drawH >= 52) {
            this._drawCastShadow(x, y, rx * 0.92, rx * 0.44, 0.27 * alpha, clamp(drawH / 96, 0.72, 1.45));
          }
        }
      }

      // Pre-sprite encounter sanctuary circles & runic ground halos (parity with Canvas 2D drawProp!)
      if (type === 'badger_merchant') {
        const pulse = 0.82 + 0.18 * Math.sin(time * 2.4 + seed);
        this._drawCircleSDF(x, y, 76 * s, 76 * s * 0.48, 0.28, 0.89, 0.60, 0.16 * pulse * alpha, -1.35, true);
        this._drawCircleSDF(x, y, 48 * s, 48 * s * 0.48, 1.0, 0.88, 0.49, 0.20 * pulse * alpha, -1.5, true);
        this._drawDashedEllipseGL(x, y, 68 * s, 68 * s * 0.48, 22, 0.56, time * 0.35 + seed, 2.4, 1.0, 0.86, 0.46, 0.52 * pulse * alpha, true);
        this._drawDashedEllipseGL(x, y, 56 * s, 56 * s * 0.48, 20, 0.42, -time * 0.45 + seed, 1.8, 0.38, 0.97, 0.68, 0.44 * pulse * alpha, true);
      } else if (type === 'pact_altar') {
        const pulse = 0.78 + 0.22 * Math.sin(time * 2.8 + seed);
        this._drawCircleSDF(x, y, 78 * s, 78 * s * 0.48, 0.69, 0.46, 1.0, 0.24 * pulse * alpha, -1.4, true);
        this._drawCircleSDF(x, y, 70 * s, 70 * s * 0.48, 0.73, 0.50, 1.0, 0.56 * pulse * alpha, 0.93, true);
        this._drawDashedEllipseGL(x, y, 58 * s, 58 * s * 0.48, 20, 0.48, -time * 0.55 + seed, 2.0, 1.0, 0.85, 0.42, 0.50 * pulse * alpha, true);
      } else if (type === 'runestone' || type === 'autumn_shrine') {
        const pulse = 0.78 + 0.22 * Math.sin(time * 2.1 + seed);
        const isAut = type === 'autumn_shrine';
        this._drawDashedEllipseGL(x, y, 44 * s, 44 * s * 0.45, 16, 0.45, time * 0.25 + seed, 2.0, 1.0, isAut ? 0.72 : 0.88, isAut ? 0.30 : 0.50, (isAut ? 0.34 : 0.30) * pulse * alpha, true);
      } else if (type === 'chest') {
        const pulse = 0.82 + 0.18 * Math.sin(time * 3.4 + seed);
        this._drawCircleSDF(x, y + 2, 42 * s * pulse, 20 * s * pulse, 1.0, 0.85, 0.42, 0.24 * pulse * alpha, -1.5, true);
      }

      if (isImageReady(img)) {
        this._setBlend('normal');
        const coverFlash = prop.coverFlash > 0 ? clamp(prop.coverFlash, 0, 1) : 0;
        const tex = this._getImgTex(img, false);
        if (this.qLevel >= 1 && isFoliage) {
          // Travelling Studio Ghibli wind wave + rustle impulse: base pinned to ground, canopy sways organically!
          const wave = Math.sin(time * (isTall ? 1.55 : 2.25) + x * 0.0042 + y * 0.0026 + seed)
                     + 0.45 * Math.sin(time * (isTall ? 2.85 : 3.7) - x * 0.0075 + seed * 1.7);
          const amp = isTall ? (drawH * 0.036) : ((type === 'fern' || type === 'sky_blossoms') ? drawH * 0.068 : drawH * 0.026);
          const rustle = (prop.rustleAngle || 0) * drawH * 0.55;
          const shearX = wave * amp * (this.qLevel >= 2 ? 1.18 : 0.95) + rustle;
          const topLiftY = Math.abs(shearX) * 0.14;
          this._drawTexRectShear(tex, x, y, drawW, drawH, spec.anchorY, shearX, topLiftY, false, 1, 1, 1, alpha, coverFlash, 1);
        } else {
          // Baseline Low quality or non-foliage rigid prop
          let rot = 0;
          if (isTall) {
            rot = Math.sin(time * 1.45 + seed) * 0.022;
          } else if (type === 'fern' || type === 'sky_blossoms') {
            rot = Math.sin(time * 2.1 + seed) * 0.04;
          }
          const rimMode = (this.qLevel >= 1 && !isFlatGround) ? 1 : 0;
          this._drawTexRect(tex, x, y, drawW, drawH, spec.anchorY, rot, false, 1, 1, 1, alpha, coverFlash, 0, 0, 1, 1, rimMode);
        }
      }

      // Soft decorative lantern / crystal / mushroom / encounter glows (batched after Y-sort!)
      if (type === 'mushrooms' || type === 'crystal_mushrooms') {
        const pulse = 0.80 + 0.20 * Math.sin(time * 2.6 + seed);
        this._queueGlow(x, y - 16 * s, (type === 'crystal_mushrooms' ? 54 : 46) * s * pulse, '#48f5ff', (type === 'crystal_mushrooms' ? 0.32 : 0.25) * alpha);
      } else if (type === 'autumn_mushrooms') {
        const pulse = 0.84 + 0.16 * Math.sin(time * 2.2 + seed);
        this._queueGlow(x, y - 14 * s, 40 * s * pulse, '#ffbd4a', 0.20 * alpha);
      } else if (type === 'runestone' || type === 'autumn_shrine') {
        const pulse = 0.78 + 0.22 * Math.sin(time * 2.1 + seed);
        const isAut = type === 'autumn_shrine';
        this._queueGlow(x, y - 34 * s, 58 * s * pulse, isAut ? '#ffaa3e' : '#ffd76a', (isAut ? 0.28 : 0.24) * alpha);
      } else if (type === 'crystal_cluster') {
        const pulse = 0.80 + 0.20 * Math.sin(time * 2.4 + seed);
        this._queueGlow(x, y - 38 * s, 72 * s * pulse, '#3cf6ee', 0.34 * alpha);
      } else if (type === 'crystal_stalagmite') {
        const pulse = 0.78 + 0.22 * Math.sin(time * 2.2 + seed);
        this._queueGlow(x, y - 42 * s, 56 * s * pulse, '#38e8ff', 0.26 * alpha);
      } else if (type === 'frost_crystal') {
        const pulse = 0.80 + 0.20 * Math.sin(time * 2.5 + seed);
        this._queueGlow(x, y - 42 * s, 68 * s * pulse, '#8aeaff', 0.30 * alpha);
      } else if (type === 'chest') {
        const pulse = 0.82 + 0.18 * Math.sin(time * 3.4 + seed);
        this._queueGlow(x, y - 18 * s, (prop.opened ? 58 : 44) * s * pulse, '#ffda6b', (prop.opened ? 0.38 : 0.28) * alpha);
      } else if (type === 'badger_merchant') {
        const pulse = 0.82 + 0.18 * Math.sin(time * 2.4 + seed);
        this._queueGlow(x, y - 10 * s, 82 * s * pulse, '#ffd666', 0.22 * alpha);
      } else if (type === 'autumn_stump') {
        const lx = x + drawW * ((spec.lanternNX || 0.82) - 0.5);
        const ly = y - drawH * (spec.anchorY - (spec.lanternNY || 0.33));
        this._queueGlow(lx, ly, 42 * s, '#ffb84a', 0.42 * alpha);
      } else if (type === 'frost_lantern') {
        const lx = x + drawW * ((spec.lanternNX || 0.71) - 0.5);
        const ly = y - drawH * (spec.anchorY - (spec.lanternNY || 0.39));
        this._queueGlow(lx, ly, 44 * s, '#ffb84a', 0.44 * alpha);
      } else if (type === 'lantern_stump') {
        this._queueGlow(x, y - 28 * s, 42 * s, '#ffbd59', 0.36 * alpha);
      } else if (type === 'pact_altar') {
        const lx = x + drawW * ((spec.orbNX || 0.476) - 0.5);
        const ly = y - drawH * (spec.anchorY - (spec.orbNY || 0.146));
        this._queueGlow(lx, ly, 48 * s, '#b478ff', 0.46 * alpha);
      }
    }

    _drawSpriteEntityGL(img, x, y, drawW, drawH, o) {
      const alpha = o.alpha !== undefined ? clamp(o.alpha, 0, 1) : 1;
      if (alpha <= 0.005) return;
      const anchorY = o.anchorY !== undefined ? o.anchorY : 0.78;
      const hopY = o.hopY || 0;
      const tilt = o.tilt || 0;
      const facingScale = o.facingScale !== undefined ? o.facingScale : (o.facing !== undefined && o.facing < 0 ? -1 : 1);
      const sx = o.scaleX !== undefined ? o.scaleX : 1;
      const sy = o.scaleY !== undefined ? o.scaleY : 1;
      const shadowR = o.shadowRadius !== undefined ? o.shadowRadius : Math.max(16, drawW * 0.34);
      const shadowA = o.shadowAlpha !== undefined ? o.shadowAlpha : 0.40;
      const wingFlap = o.wingFlap || 0;
      const t = o.time || 0;

      if (shadowR > 0 && shadowA > 0) {
        const air = clamp(1 - Math.max(0, hopY) / 145, 0.42, 1);
        this._drawShadow(x, y + 2, shadowR * air * Math.abs(sx), shadowR * 0.42 * air, shadowA * air * alpha);
        if (this.qLevel >= 1) {
          this._drawCastShadow(x, y + 2, shadowR * air * Math.abs(sx) * 0.90, shadowR * 0.40 * air, shadowA * air * alpha * 0.72, clamp(drawH / 92, 0.75, 1.85));
        }
      }

      if (o.glowColor && o.glowRadius > 0) {
        const pulse = 0.88 + 0.12 * Math.sin(t * 4.2 + x * 0.02);
        this._queueGlow(x, y - hopY - drawH * (anchorY - 0.48), o.glowRadius * pulse, o.glowColor, 0.36 * alpha);
      }

      let fSX = 1, fSY = 1, fTilt = 0, fLift = 0;
      if (wingFlap > 0) {
        const wf = Math.sin(t * 13.5 + x * 0.03);
        fSX = 1 + wf * 0.065 * wingFlap;
        fSY = 1 - wf * 0.055 * wingFlap;
        fTilt = Math.sin(t * 6.75 + y * 0.02) * 0.045 * wingFlap;
        fLift = Math.cos(t * 13.5 + x * 0.03) * 2.8 * wingFlap;
      }

      if (!isImageReady(img)) return;
      const tex = this._getImgTex(img, false);
      const flipX = facingScale < 0;
      const finalW = drawW * Math.abs(facingScale) * sx * fSX;
      const finalH = drawH * sy * fSY;

      let u0 = 0, v0 = 0, u1 = 1, v1 = 1;
      if (o.srcRect) {
        const iw = img.naturalWidth || 1;
        const ih = img.naturalHeight || 1;
        // Tiny 0.5px inset prevents atlas cell bleeding on linear filtering
        u0 = (o.srcRect.sx + 0.5) / iw;
        v0 = (o.srcRect.sy + 0.5) / ih;
        u1 = (o.srcRect.sx + o.srcRect.sw - 0.5) / iw;
        v1 = (o.srcRect.sy + o.srcRect.sh - 0.5) / ih;
      }

      let tintR = 1, tintG = 1, tintB = 1;
      if (o.tintColor) {
        const tc = getColorRGB(o.tintColor);
        tintR = tc[0]; tintG = tc[1]; tintB = tc[2];
      }

      const mode = o.shaderMode !== undefined ? o.shaderMode : (this.qLevel >= 1 ? 1 : 0);
      const fxParam = o.shaderParam !== undefined ? o.shaderParam : (o.flash || 0);
      this._setBlend('normal');
      this._drawTexRect(tex, x, y - hopY - fLift, finalW, finalH, anchorY, tilt + fTilt, flipX, tintR, tintG, tintB, alpha, fxParam, u0, v0, u1, v1, mode);
    }

    _drawPlayerGL(engine, time) {
      const r = engine.run;
      const pl = r.player;
      const anim = pl.anim;
      const A = engine.assets;
      const heroAsset = r.foxAsset || r.fox.asset;
      const heroPal = r.foxPalette || r.fox.palette;
      const atlasImg = A[`${heroAsset}_anim`];
      const useAtlas = !!(isImageReady(atlasImg) && atlasImg.naturalWidth >= 512 && anim);
      const baseImg = A[heroAsset];
      const turnImg = A[`${heroAsset}_turn`];

      const st = anim ? anim.state : 'idle';
      const turnDur = anim ? (anim.turnDur || 0.18) : 0.18;
      const turnT = anim && anim.turnTimer > 0 ? 1 - anim.turnTimer / turnDur : 1;
      const turnAllowed = !!(anim && anim.turnTimer > 0 && (st === 'idle' || st === 'run' || st === 'cast'));
      const turnImgOk = !!(isImageReady(turnImg) && turnImg.naturalWidth >= 128);
      const inTurnPivot = turnAllowed && turnImgOk && turnT >= 0.24 && turnT < 0.78;
      const inTurnPre = turnAllowed && turnT < 0.24;
      const inTurnPost = turnAllowed && turnT >= 0.78;

      const CELL = useAtlas ? (atlasImg.naturalWidth / 4) : 0;
      const srcRect = inTurnPivot ? null : (useAtlas ? { sx: anim.col * CELL, sy: anim.row * CELL, sw: CELL, sh: CELL } : null);
      const img = inTurnPivot ? turnImg : (useAtlas ? atlasImg : baseImg);
      const sz = (useAtlas || inTurnPivot) ? { w: 96, h: 96 } : this._fitSize(baseImg, 76);
      const anchorY = (useAtlas || inTurnPivot) ? 0.9375 : 0.78;

      // Subtle golden aim indicator chevron (hidden when hero has fallen!)
      if (!r.dyingAnim) {
        const aimAng = Math.atan2(pl.lastDirY || 0, pl.lastDirX || pl.facing || 1);
        const ax = pl.x + Math.cos(aimAng) * 34;
        const ay = pl.y + 4 + Math.sin(aimAng) * 24;
        this._drawCircleSDF(ax, ay, 4.5, 4.5, 1.0, 0.91, 0.58, 0.65, 0, true);
      }

      // Kinowa animacja porażki bohatera w WebGL2 (3 fazy + unikalny motyw dla każdego z 7 zwierząt!)
      if (r.dyingAnim) {
        const da = r.dyingAnim;
        const p = clamp(da.t / Math.max(0.1, da.dur || 2.05), 0, 1);
        const fDir = da.fallDir || -1;
        let dX = pl.x;
        let dY = pl.y;
        let dHop = 0;
        let dTilt = 0;
        let dSX = 1;
        let dSY = 1;
        if (da.t < 0.44) {
          const u = clamp(da.t / 0.44, 0, 1);
          dHop = Math.sin(u * Math.PI) * 28;
          dX += fDir * (u * 14);
          dTilt = fDir * (u * 1.18);
          dSX = 1.04 - 0.08 * Math.sin(u * Math.PI);
          dSY = 0.96 + 0.12 * Math.sin(u * Math.PI);
        } else {
          const settle = clamp((da.t - 0.44) / 0.22, 0, 1);
          const bounce = Math.sin(settle * Math.PI) * (1 - settle) * 5.5;
          const pant = Math.sin(time * 3.8);
          dHop = bounce;
          dX += fDir * 14;
          dY += 8;
          dTilt = fDir * (1.18 + 0.14 * settle);
          dSX = 1.07 + pant * 0.025;
          dSY = 0.88 - pant * 0.025;
        }
        const fadeOut = p > 0.78 ? lerp(1, 0.72, (p - 0.78) / 0.22) : 1;
        const hurtRect = useAtlas ? { sx: 2 * CELL, sy: 3 * CELL, sw: CELL, sh: CELL } : null;
        const foxImg = useAtlas ? atlasImg : baseImg;
        const foxCol = getColorRGB(heroPal.accent || '#ff9eb8');

        // Subtelny krąg skupienia pod poległym bohaterem
        this._drawCircleSDF(dX, pl.y + 6, 36 + p * 12, 15 + p * 5, foxCol[0], foxCol[1], foxCol[2], (1 - p * 0.42) * 0.56, 0.86, true);
        if (da.foxId === 'raccoon') {
          this._drawCircleSDF(dX, pl.y + 5, 42, 18, 1.0, 0.48, 0.18, (1 - p) * 0.42, -1.6, true);
        }

        // Bohater w fazie przewrotki / spoczynku na boku
        this._drawSpriteEntityGL(foxImg, dX, dY, sz.w, sz.h, {
          srcRect: hurtRect,
          anchorY,
          facing: pl.facing,
          facingScale: pl.facing < 0 ? -1 : 1,
          hopY: dHop,
          scaleX: dSX,
          scaleY: dSY,
          tilt: dTilt,
          flash: pl.hitFlash,
          alpha: fadeOut,
          shadowRadius: 30,
          shadowAlpha: 0.36 * fadeOut,
          glowColor: heroPal.lightColor || '#ffe494',
          glowRadius: 34 * (1 - p * 0.35),
          time
        });

        // Unikalny motyw pożegnalny dla każdego z 7 bohaterów!
        if (da.propKind) {
          const propTex = this._resolveWpnTex(A, 'prop_' + da.propKind, this.stamps[da.propKind]);
          if (propTex) {
            const propRim = this.qLevel >= 1 ? 1 : 0;
            const propLift = Math.max(0, (pl.y + 6) - da.crownY);
            const propShSc = clamp(1 - propLift / 75, 0.45, 1);
            this._setBlend('normal');
            this._drawShadow(da.crownX, pl.y + 12, 16 * propShSc, 6.5 * propShSc, 0.32 * fadeOut);
            this._drawTexRect(propTex, da.crownX, da.crownY, 44, 44, 0.54, da.crownRot, false, 1, 1, 1, fadeOut, 0, 0, 0, 1, 1, propRim);
            const propGlow = da.propKind === 'fallen_mallet' ? '#78f0a4' : da.propKind === 'fallen_toque' ? '#ffe6a3' : '#ffe066';
            this._queueGlow(da.crownX, da.crownY - 4, 24, propGlow, 0.45 * fadeOut);
          }
        } else if (da.foxId === 'hare' && da.t > 0.32) {
          const sp = clamp((da.t - 0.32) / 1.55, 0, 1);
          const spiritA = Math.sin(sp * Math.PI) * 0.50;
          this._drawSpriteEntityGL(foxImg, dX, dY - 12 - sp * 48, sz.w, sz.h, {
            srcRect: useAtlas ? { sx: 0, sy: 0, sw: CELL, sh: CELL } : null,
            anchorY,
            facing: pl.facing,
            facingScale: pl.facing < 0 ? -1 : 1,
            alpha: spiritA,
            shadowAlpha: 0,
            tintColor: '#b8d0ff',
            glowColor: '#b4c6ff',
            glowRadius: 56,
            time
          });
        } else if (da.foxId === 'star' && da.t > 0.28 && this.stamps.star5) {
          const sp = clamp((da.t - 0.28) / 1.45, 0, 1);
          const sa = Math.sin(sp * Math.PI) * 0.94;
          const stRgb = getColorRGB(heroPal.accent || '#ffe878');
          this._setBlend('additive');
          for (let k = 0; k < 5; k++) {
            const a = -Math.PI * 0.85 + (k / 4) * Math.PI * 0.7;
            const sx2 = dX + Math.cos(a) * (32 + sp * 22);
            const sy2 = dY - 22 + Math.sin(a) * (20 + sp * 16) - sp * 28;
            const stSz = 16 + (k % 2) * 6;
            this._drawTexRect(this.stamps.star5, sx2, sy2, stSz, stSz, 0.5, time * 3.5 + k, false, stRgb[0], stRgb[1], stRgb[2], sa, 0, 0, 0, 1, 1);
          }
        } else if (da.foxId === 'bear' && da.t > 0.24 && this.stamps.snowflake) {
          const sp = clamp((da.t - 0.24) / 1.5, 0, 1);
          const fa = (1 - sp * 0.6) * 0.92;
          this._setBlend('additive');
          for (let k = 0; k < 6; k++) {
            const a = (k / 6) * TAU + time * 1.1;
            const fx2 = dX + Math.cos(a) * (24 + sp * 36);
            const fy2 = pl.y + 2 + Math.sin(a) * (12 + sp * 18) - sp * 10;
            this._drawTexRect(this.stamps.snowflake, fx2, fy2, 24, 24, 0.5, time * 2.6 + k, false, 0.82, 0.96, 1.0, fa, 0, 0, 0, 1, 1);
          }
        } else if (da.foxId === 'lynx' && da.t > 0.35 && this.stamps.leaf) {
          const sp = clamp((da.t - 0.35) / 1.4, 0, 1);
          this._setBlend('normal');
          for (let k = 0; k < 5; k++) {
            const a = k * 1.25 + 0.4;
            const lx = dX + Math.cos(a) * (16 + k * 4);
            const ly = pl.y + 4 + Math.sin(a) * 8 - (1 - sp) * 14;
            const lc = k % 2 === 0 ? [0.92, 0.36, 0.16] : [0.96, 0.70, 0.22];
            this._drawTexRect(this.stamps.leaf, lx, ly, 22, 16, 0.5, a + sp * 1.2, false, lc[0], lc[1], lc[2], Math.min(1, sp * 2) * fadeOut, 0, 0, 0, 1, 1);
          }
        }

        // Wirujące złote gwiazdki oszołomienia nad głową bohatera
        if (da.t >= 0.32 && this.stamps.dizzy_star) {
          const headX = dX + fDir * 20;
          const headY = dY - 28;
          this._setBlend('normal');
          for (let k = 0; k < 3; k++) {
            const a = time * 5.2 + (k / 3) * TAU;
            const sx2 = headX + Math.cos(a) * 18;
            const sy2 = headY + Math.sin(a) * 6.5;
            this._drawTexRect(this.stamps.dizzy_star, sx2, sy2, 16, 16, 0.5, time * 4 + k, false, 1.0, 0.90, 0.30, fadeOut, 0, 0, 0, 1, 1);
          }
        }

        // Pęknięte rubinowe serduszko (natychmiast jasny sygnał: 0 HP!)
        if (da.t < 1.38 && this.stamps.broken_heart) {
          const hpP = clamp(da.t / 1.38, 0, 1);
          const hA = hpP < 0.15 ? hpP / 0.15 : (hpP > 0.72 ? (1 - hpP) / 0.28 : 1);
          const hScale = 1.0 + Math.sin(Math.min(1, da.t * 4) * Math.PI) * 0.26;
          const hSz = 42 * hScale;
          const hy = dY - 56 - hpP * 26;
          this._queueGlow(dX, hy, 34, '#ff4866', 0.52 * hA);
          this._setBlend('normal');
          this._drawTexRect(this.stamps.broken_heart, dX, hy, hSz, hSz, 0.5, 0, false, 1, 1, 1, hA, 0, 0, 0, 1, 1);
        }
        return;
      }

      // Ultimate levitation ring
      if (r.ult && r.ult.active) {
        const pulse = 1 + 0.08 * Math.sin(time * 10);
        const rgb = getColorRGB(heroPal.accent || '#ffe484');
        this._drawCircleSDF(pl.x, pl.y + 2, 30 * pulse, 13 * pulse, rgb[0], rgb[1], rgb[2], 0.58, 0.85, true);
      }

      // Dash afterimages
      const dashAtlas = useAtlas ? atlasImg : baseImg;
      for (let i = 0; i < pl.afterimages.length; i++) {
        const ai = pl.afterimages[i];
        const aiRect = useAtlas && ai.col !== undefined
          ? { sx: ai.col * CELL, sy: ai.row * CELL, sw: CELL, sh: CELL }
          : (useAtlas ? { sx: 2 * CELL, sy: 2 * CELL, sw: CELL, sh: CELL } : null);
        this._drawSpriteEntityGL(dashAtlas, ai.x, ai.y, sz.w, sz.h, {
          srcRect: aiRect, anchorY, facing: ai.facing, facingScale: ai.facing,
          alpha: ai.alpha * 0.56, shadowAlpha: 0, glowColor: heroPal.accent, glowRadius: 36, time
        });
      }

      const faceFrom = anim && anim.turnFromFacing ? (anim.turnFromFacing < 0 ? -1 : 1) : (pl.facing < 0 ? -1 : 1);
      const faceSc = inTurnPivot ? 1 : (inTurnPre ? faceFrom : (pl.facing < 0 ? -1 : 1));
      const spr = anim ? anim.springS : 0;
      let hopY = 0, sx = 1 + spr, sy = 1 - spr * 0.85, tilt = 0;

      if (inTurnPre) {
        const k = clamp(turnT / 0.24, 0, 1);
        hopY = 0.5; sx *= 1 - 0.30 * k; sy *= 1 - 0.035 * k; tilt = -faceFrom * 0.06 * k;
      } else if (inTurnPivot) {
        const u = clamp((turnT - 0.24) / 0.54, 0, 1);
        const arc = Math.sin(u * Math.PI);
        hopY = 4.2 * arc; sx *= 0.94 + 0.08 * arc; sy *= 0.98 + 0.04 * arc; tilt = (pl.facing - faceFrom) * 0.035 * (u - 0.5);
      } else if (inTurnPost) {
        const k = clamp((turnT - 0.78) / 0.22, 0, 1);
        hopY = 0.8 * (1 - k); sx *= 0.76 + 0.24 * k; sy *= 0.97 + 0.03 * k; tilt = pl.facing * 0.05 * (1 - k);
      } else if (st === 'dash') {
        const dp = clamp(pl.dashTimer / 0.22, 0, 1);
        hopY = 9 + Math.sin(dp * Math.PI) * 5; sx *= 1.07; sy *= 0.95; tilt = pl.facing * 0.06;
      } else if (st === 'ult') {
        hopY = 7 + Math.sin(time * 9) * 3.5; sx *= 1.03; sy *= 1.03;
      } else if (st === 'hurt') {
        tilt = -pl.facing * 0.09 * Math.sin(time * 32);
      } else if (st === 'run') {
        const stride = Math.abs(Math.sin(pl.walkPhase));
        hopY = useAtlas ? stride * 2.4 : stride * 5.2;
        tilt = pl.facing * Math.sin(pl.walkPhase) * (useAtlas ? 0.028 : 0.06);
      } else {
        const breath = Math.sin(time * 3.1);
        sx *= 1 + breath * 0.014; sy *= 1 - breath * 0.014;
      }

      let drawX = pl.x;
      let drawY = pl.y;
      let finalFaceSc = faceSc;
      if (anim && anim.lungeTimer > 0) {
        const lp = clamp(1 - anim.lungeTimer / 0.18, 0, 1);
        const arc = Math.sin(lp * Math.PI);
        drawX += (anim.lungeDirX || pl.facing || 1) * arc * 12;
        drawY += (anim.lungeDirY || 0) * arc * 10;
        sx *= 1 + 0.15 * arc;
        sy *= 1 - 0.10 * arc;
        hopY += 3.5 * arc;
        tilt += (anim.lungeDirX >= 0 ? 1 : -1) * 0.14 * arc;
      }
      if (anim && anim.spinTimer > 0) {
        const sp = clamp(1 - anim.spinTimer / 0.28, 0, 1);
        const spinArc = Math.sin(sp * Math.PI);
        const cosSpin = Math.cos(sp * TAU);
        finalFaceSc = (cosSpin >= 0 ? 1 : -1) * Math.max(0.24, Math.abs(cosSpin));
        hopY += 6.5 * spinArc;
        sx *= 1.04 + 0.08 * spinArc;
        sy *= 0.96;
        tilt += Math.sin(sp * TAU) * 0.11;
      }

      const invulnBlink = pl.invulnTimer > 0 && pl.dashTimer <= 0 && !(r.ult && r.ult.active && r.fox.id === 'hare') && Math.floor(time * 16) % 2 === 0;
      const foxGlow = heroPal.lightColor || '#ffe694';

      const reducedFx = !!(global && global.__LISEK_REDUCED_FX__);
      this._drawSpriteEntityGL(img, drawX, drawY, sz.w, sz.h, {
        srcRect, anchorY, facing: pl.facing, facingScale: finalFaceSc,
        hopY, scaleX: sx, scaleY: sy, tilt,
        flash: reducedFx ? (pl.hitFlash || 0) * 0.30 : pl.hitFlash, alpha: invulnBlink ? 0.62 : (r.ult && r.ult.active && r.fox.id === 'hare' ? 0.82 : 1),
        shadowRadius: 27, shadowAlpha: 0.44,
        glowColor: (r.ult && r.ult.active) ? (heroPal.accent || foxGlow) : (pl.dashTimer > 0 ? heroPal.accent : foxGlow),
        glowRadius: (r.ult && r.ult.active) ? 62 : (pl.dashTimer > 0 ? 50 : 40),
        time
      });
    }

    _drawMoonCloneGL(engine, mc, time) {
      const r = engine.run;
      const A = engine.assets;
      const heroAsset = r.foxAsset || r.fox.asset;
      const atlasImg = A[`${heroAsset}_anim`];
      const useAtlas = !!(isImageReady(atlasImg) && atlasImg.naturalWidth >= 512);
      const img = useAtlas ? atlasImg : A[heroAsset];
      const CELL = useAtlas ? (atlasImg.naturalWidth / 4) : 0;
      const srcRect = useAtlas ? { sx: 1 * CELL, sy: 2 * CELL, sw: CELL, sh: CELL } : null;
      const sz = useAtlas ? { w: 94, h: 94 } : this._fitSize(img, 74);
      const anchorY = useAtlas ? 0.9375 : 0.78;
      const delay = Math.max(0.05, Number(mc.delay) || 0.65);
      const p = clamp((Number(mc.timer) || 0) / delay, 0, 1);
      const ringR = Math.max(4, (Number(mc.radius) || 75) * p);

      // Growing lunar detonation ring beneath clone (1:1 parity with Canvas 2D _renderMoonClone!)
      this._drawCircleSDF(mc.x, mc.y, ringR, ringR, 0.75, 0.84, 1.0, 0.45 + p * 0.50, 0.92, true);

      this._drawSpriteEntityGL(img, mc.x, mc.y, sz.w, sz.h, {
        srcRect, anchorY,
        facing: mc.facing !== undefined ? mc.facing : r.player.facing,
        hopY: 6 + Math.sin(time * 14) * 3,
        scaleX: 1 + p * 0.18,
        scaleY: 1 + p * 0.18,
        flash: p * 0.7,
        alpha: 0.78,
        tintColor: '#d4e2ff',
        shadowAlpha: 0.22,
        glowColor: '#c2d8ff',
        glowRadius: 48 + p * 30,
        time
      });
    }

    _drawEnemyGL(engine, e, time) {
      const A = engine.assets;
      const pl = engine.run && engine.run.player;
      let img = A[e.def.asset];
      let srcRect = null;
      let anchorY = 0.78;
      let sz;

      const animKey = `${e.def.asset}_anim`;
      const animImg = A[animKey];
      const has4x1 = !!(isImageReady(animImg) && animImg.naturalWidth >= 512);
      const hasBossWing = !!(e.isBoss && (e.id === 'moon_owl' || e.id === 'crystal_dragon'));
      // Exact match to FLYING_ENEMY_IDS in lisek_game.js (all 14 winged / floating enemies & bosses)
      const isWinged = e.id === 'moth' || e.id === 'bat' || e.id === 'lantern' || e.id === 'wasp' ||
                       e.id === 'crow' || e.id === 'pumpkin' || e.id === 'crystal_wisp' || e.id === 'ice_spirit' ||
                       e.id === 'sky_seraph' || e.id === 'sun_construct' ||
                       e.id === 'moon_owl' || e.id === 'crystal_dragon' || e.id === 'aurora_queen' || e.id === 'astral_phoenix';

      if (has4x1) {
        const fw = animImg.naturalWidth / 4;
        const fh = animImg.naturalHeight;
        const walkCycle = [0, 1, 2, 1];
        const beh = e.def && e.def.behavior;
        const distPl = pl ? Math.hypot(e.x - pl.x, e.y - pl.y) : 999;
        let col = walkCycle[Math.floor(e.animPhase * 1.15) & 3];

        if (e.isBoss) {
          if (e.patternTimer !== undefined) {
            if (e._prevPatT !== undefined && e.patternTimer > e._prevPatT + 0.5) e._atkVisUntil = time + 0.48;
            e._prevPatT = e.patternTimer;
          }
          const bossAtk = (e.bossAttackFlash > 0) || Boolean(e.leapState) || Boolean(e.dashState) ||
                          (e._atkVisUntil > time) || (e.patternTimer !== undefined && e.patternTimer > 0 && e.patternTimer < 0.36);
          col = bossAtk ? 3 : walkCycle[Math.floor(e.animPhase * (e.phase >= 2 ? 1.5 : 1.05)) & 3];
        } else if (e.id === 'bat' || e.id === 'moth' || e.id === 'wasp' || e.id === 'scarab') {
          // Pure 4-frame wing-beat / scuttle sheets (no projectile/beam in col=3)
          col = Math.floor(e.animPhase * 1.35) & 3;
        } else if (beh === 'hop') {
          // Toad & Slime: col=1 is stretched airborne leap; col=3 when toad fires spore bubble; col=0/2 ground squat/sit
          if (e.id === 'toad' && e.actionTimer !== undefined) {
            if (e._prevActT !== undefined && e.actionTimer > e._prevActT + 0.5) e._atkVisUntil = time + 0.44;
            e._prevActT = e.actionTimer;
          }
          if ((e.leapState && e.leapState.airborne) || Math.sin(e.animPhase) > 0.32) {
            col = 1;
          } else if (e.id === 'toad' && ((e._atkVisUntil > time) || (e.actionTimer !== undefined && e.actionTimer > 0 && e.actionTimer < 0.16 && distPl < 360))) {
            col = 3;
          } else {
            col = Math.sin(e.animPhase) < -0.25 ? 2 : 0;
          }
        } else if (beh === 'charge') {
          const charging = (e.chargeTimer > 0) || (e.actionTimer !== undefined && e.actionTimer > 0 && e.actionTimer < 0.18 && distPl < 340);
          col = charging ? 3 : walkCycle[Math.floor(e.animPhase * 1.2) & 3];
        } else if (beh === 'ranged_orb' || beh === 'waddle_spore' || beh === 'burst_thorn' || beh === 'tank_slam' || beh === 'skitter_frost') {
          if (e.actionTimer !== undefined) {
            if (e._prevActT !== undefined && e.actionTimer > e._prevActT + 0.5) e._atkVisUntil = time + 0.44;
            e._prevActT = e.actionTimer;
          }
          const attacking = (e._atkVisUntil > time) || (e.actionTimer !== undefined && e.actionTimer > 0 && e.actionTimer < 0.16 && distPl < 420);
          col = attacking ? 3 : walkCycle[Math.floor(e.animPhase * 1.15) & 3];
        } else if (e.id === 'crow') {
          const swooping = distPl < 155 && Math.sin(e.animPhase * 1.3) > 0.55;
          col = swooping ? 3 : walkCycle[Math.floor(e.animPhase * 1.35) & 3];
        } else if (e.id === 'sky_seraph') {
          if (e.actionTimer !== undefined) {
            if (e._prevActT !== undefined && e.actionTimer > e._prevActT + 0.5) e._atkVisUntil = time + 0.44;
            e._prevActT = e.actionTimer;
          }
          const seraphAtk = (e._atkVisUntil > time) || (e.actionTimer !== undefined && e.actionTimer > 0 && e.actionTimer < 0.16 && distPl < 420);
          col = seraphAtk ? 3 : walkCycle[Math.floor(e.animPhase * 1.25) & 3];
        }

        img = animImg;
        srcRect = { sx: col * fw, sy: 0, sw: fw, sh: fh };
        anchorY = 0.90;
        const s = e.isBoss ? Math.round(e.spriteSize * 1.08) : Math.round(e.spriteSize * 1.06);
        sz = { w: s, h: s };
      } else if (hasBossWing) {
        const flapWave = Math.sin(e.animPhase * 1.45);
        const fKey = flapWave > 0.34 ? `${e.def.asset}_up` : flapWave < -0.34 ? `${e.def.asset}_down` : e.def.asset;
        if (isImageReady(A[fKey])) {
          img = A[fKey];
          if (fKey === 'boss_moon_owl_down') {
            // Compensate 24px higher bottom edge in boss_moon_owl_down.png (320px canvas)
            anchorY = 0.78 - 24 / (img.naturalHeight || 320);
          }
        }
        sz = this._fitSize(img, e.spriteSize);
      } else {
        sz = this._fitSize(img, e.spriteSize);
      }

      let hopY = 0;
      if (e.slipTimer > 0) hopY = 8 + Math.abs(Math.sin(time * 18)) * 5;
      else if (e.leapState) hopY = e.leapState.hopY;
      else if (e.def.behavior === 'hop') hopY = Math.abs(Math.sin(e.animPhase)) * (has4x1 ? 7 : 12);
      else if (isWinged) hopY = 12 + Math.sin(e.animPhase) * (has4x1 ? 4.5 : 6);
      else hopY = Math.abs(Math.sin(e.animPhase)) * (has4x1 ? 2.0 : 3.5);

      const tilt = e.slipTimer > 0
        ? (e.slipSpin || 0)
        : e.def.behavior === 'roll'
          ? e.facing * Math.sin(e.animPhase * 1.4) * (has4x1 ? 0.14 : 0.25)
          : Math.sin(e.animPhase) * (has4x1 ? 0.03 : 0.05);

      if (e.isElite) {
        const pulse = 1 + 0.07 * Math.sin(time * 6.5);
        this._drawCircleSDF(e.x, e.y + 4, e.radius * 1.26 * pulse, e.radius * 0.62 * pulse, 1.0, 0.81, 0.33, 0.92, 0.84, false);
      }

      const reducedFx = !!(global && global.__LISEK_REDUCED_FX__);
      const effFlash = reducedFx ? (e.hitFlash || 0) * 0.32 : (e.hitFlash || 0);
      const hitFlashing = effFlash > 0.05;
      const useElemShader = this.qLevel >= 1 && !hitFlashing && (e.freezeTimer > 0 || e.burnTimer > 0);
      this._drawSpriteEntityGL(img, e.x, e.y, sz.w, sz.h, {
        srcRect, anchorY, facing: e.facing, hopY, tilt,
        flash: effFlash,
        shaderMode: useElemShader ? 4 : (this.qLevel >= 1 ? 1 : 0),
        shaderParam: useElemShader ? (e.freezeTimer > 0 ? 1.0 : -1.0) : effFlash,
        tintColor: e.freezeTimer > 0 ? '#a8eeff' : e.burnTimer > 0 ? '#ffc49c' : null,
        shadowRadius: e.isBoss ? 50 : Math.max(17, e.radius * 1.12),
        shadowAlpha: 0.42,
        glowColor: e.freezeTimer > 0 ? '#8ce8ff' : e.burnTimer > 0 ? '#ff7b3b' : e.isElite ? '#ffbe42' : (e.isBoss || e.id === 'scarab' || e.id === 'lantern') ? e.def.color : null,
        glowRadius: e.isBoss ? 72 : e.isElite ? 48 : (e.freezeTimer > 0 || e.burnTimer > 0 ? 36 : 32),
        wingFlap: (has4x1 || hasBossWing) ? (isWinged ? 0.22 : 0) : (isWinged ? (e.id === 'bat' ? 1.25 : 0.88) : 0),
        time: time + e.animPhase * 0.2
      });

      // Cartoon orbiting dizzy stars when stunned (Skillet) or confused (Puffball Spores)
      if ((e.stunTimer > 0 || e.confuseTimer > 0) && this.stamps.dizzy_star) {
        const confused = e.confuseTimer > 0 && !(e.stunTimer > 0);
        const rad = Math.max(15, e.radius * 0.72);
        const syBase = e.y - sz.h * 0.78 - hopY;
        const c = confused ? [0.76, 0.96, 0.35] : [1.0, 0.90, 0.30];
        this._drawCircleSDF(e.x, syBase, rad, rad * 0.36, c[0], c[1], c[2], 0.55, 0.88, false);
        this._setBlend('normal');
        for (let k = 0; k < 3; k++) {
          const a = time * 5.2 + (k / 3) * TAU;
          const sx = e.x + Math.cos(a) * rad;
          const sy = syBase + Math.sin(a) * rad * 0.36;
          this._drawTexRect(this.stamps.dizzy_star, sx, sy, 15, 15, 0.5, time * 4 + k, false, c[0], c[1], c[2], 1.0, 0, 0, 0, 1, 1);
        }
      }

      // Mini HP bar for elites and tough damaged enemies
      if (!e.isBoss && (e.isElite || (e.hp < e.maxHp && e.maxHp >= 55))) {
        const bw = Math.max(30, e.radius * 1.8);
        const bx = e.x;
        const by = e.y - sz.h * 0.82 - hopY;
        const frac = clamp(e.hp / e.maxHp, 0, 1);
        this._setBlend('normal');
        this._drawTexRect(this.stamps.white, bx, by + 2, bw + 2, 6, 0.5, 0, false, 0.04, 0.055, 0.095, 0.72, 0, 0, 0, 1, 1);
        const hc = e.isElite ? [1.0, 0.75, 0.26] : e.id === 'scarab' ? [1.0, 0.85, 0.35] : [1.0, 0.42, 0.48];
        this._drawTexRect(this.stamps.white, bx - bw * 0.5 + bw * frac * 0.5, by + 2, bw * frac, 4, 0.5, 0, false, hc[0], hc[1], hc[2], 1, 0, 0, 0, 1, 1);
      }
    }

    // ------------------------------------------------------------------------
    // GPU 1/3-SCALE MULTIPLY LIGHTMAP FBO + 1/3-SCALE BLOOM FBO + RAYS + MOTES
    // ------------------------------------------------------------------------
    _renderLightingFBO(W, H, camX, camY, time, dayProgress, bossActive, biome, lights, helpers) {
      const gl = this.gl;
      const day = helpers.sampleDayState(dayProgress, bossActive, biome);
      const halfW = W * 0.5;
      const halfH = H * 0.5;
      const lw = this.lightW;
      const lh = this.lightH;
      const sxScale = lw / W;
      const syScale = lh / H;

      // 5A. Render 1/3-scale Multiply Lightmap FBO
      this._bindTarget(this.lightFbo, lw, lh, 0, 0);
      gl.clearColor(day.ambient[0] / 255, day.ambient[1] / 255, day.ambient[2] / 255, 1.0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      this._setBlend('additive');

      for (let i = 0; i < lights.length; i++) {
        const l = lights[i];
        const rad = Math.max(12, l.r || 120);
        const sx = l.x - camX + halfW;
        const sy = l.y - camY + halfH;
        if (sx + rad * 1.2 < 0 || sx - rad * 1.2 > W || sy + rad * 1.2 < 0 || sy - rad * 1.2 > H) continue;
        const intensity = l.intensity !== undefined ? clamp(l.intensity, 0, 1.5) : 0.9;
        const rgb = getColorRGB(l.color || '#ffe494');
        const a = clamp(intensity * (0.68 + day.nightness * 0.36), 0, 1);
        this._drawTexRect(this.stamps.glow, sx * sxScale, sy * syScale, rad * 2 * sxScale, rad * 2 * syScale, 0.5, 0, false, rgb[0], rgb[1], rgb[2], a, 0, 0, 0, 1, 1);
      }

      // 5B. Render 1/3-scale Additive Bloom FBO (9x less GPU pixel fillrate on 120Hz phones!)
      this._bindTarget(this.bloomFbo, lw, lh, 0, 0);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      this._setBlend('additive');
      for (let i = 0; i < lights.length; i++) {
        const l = lights[i];
        const rad = Math.max(12, l.r || 120);
        const sx = l.x - camX + halfW;
        const sy = l.y - camY + halfH;
        if (sx + rad * 1.2 < 0 || sx - rad * 1.2 > W || sy + rad * 1.2 < 0 || sy - rad * 1.2 > H) continue;
        const intensity = l.intensity !== undefined ? clamp(l.intensity, 0, 1.5) : 0.9;
        const rgb = getColorRGB(l.color || '#ffe494');
        const br = rad * 0.72;
        const ba = clamp(intensity * 0.175 * day.bloomBoost, 0.05, 0.28);
        this._drawTexRect(this.stamps.glow, sx * sxScale, sy * syScale, br * 2 * sxScale, br * 2 * syScale, 0.5, 0, false, rgb[0], rgb[1], rgb[2], ba, 0, 0, 0, 1, 1);
      }

      // 5C. Composite Lightmap (multiply) onto active world FBO; composite bloomTex ONLY on Low/Med!
      // On Ultra (this._worldFbo === sceneFbo), bloomTex is fed ONCE into POST_BLOOM_FS Gaussian pass — no double bloom!
      this._bindTarget(this._worldFbo || null, W, H, 0, 0);
      this._setBlend('multiply');
      // Note: FBO textures are upside-down in GL UV -> flip v0=1, v1=0!
      this._drawTexRect(this.lightTex, W * 0.5, H * 0.5, W, H, 0.5, 0, false, 1, 1, 1, 0.92, 0, 0, 1, 1, 0);

      this._setBlend('additive');
      if (!this._worldFbo) {
        const reducedFx = !!(global && global.__LISEK_REDUCED_FX__);
        this._drawTexRect(this.bloomTex, W * 0.5, H * 0.5, W, H, 0.5, 0, false, 1, 1, 1, reducedFx ? 0.38 : 1.0, 0, 0, 1, 1, 0);
      }

      // 5D. Volumetric God Rays (sun / moon / crystal shafts)
      if (day.rayAlpha > 0.006 && day.ray) {
        const rayRgb = [day.ray[0] / 255, day.ray[1] / 255, day.ray[2] / 255];
        const rayParallax = -camX * (biome === 'crystal' ? 0.055 : 0.075);
        const diag = Math.hypot(W, H);
        const rayCount = this.qLevel >= 2 ? (biome === 'frost' ? 4 : 7) : (biome === 'frost' ? 3 : 5);
        const rayBoost = this.qLevel >= 2 ? 1.14 : 0.96;
        for (let i = 0; i < rayCount; i++) {
          const baseFrac = biome === 'frost' ? (0.16 + i * (0.90 / rayCount)) : (0.18 + i * (0.95 / rayCount));
          const drift = Math.sin(time * (0.26 + i * 0.065) + i * 1.9) * (biome === 'crystal' ? 22 : 38);
          const ox = mod(W * baseFrac + rayParallax + drift, W * 1.2) - W * 0.06;
          const oy = -95;
          const halfRayW = (biome === 'crystal' ? (98 + (i % 3) * 38) : (135 + (i % 3) * 52)) * clamp(W / 1280, 0.65, 1.35);
          const baseAngle = biome === 'crystal' ? 1.76 : biome === 'autumn' ? 2.24 : 2.18;
          const angle = baseAngle + Math.sin(time * 0.20 + i) * 0.022;
          const len = diag * 1.02;
          const breathe = 0.58 + 0.42 * Math.sin(time * (0.52 + i * 0.12) + i * 2.1);
          const rAlpha = clamp(day.rayAlpha * rayBoost * breathe, 0, this.qLevel >= 2 ? 0.27 : 0.24);
          if (rAlpha <= 0.004) continue;
          const cx = ox + Math.cos(angle) * (len * 0.5);
          const cy = oy + Math.sin(angle) * (len * 0.5);
          this._drawTexRect(this.stamps.godray, cx, cy, len, halfRayW * 2, 0.5, angle, false, rayRgb[0], rayRgb[1], rayRgb[2], rAlpha, 0, 0, 0, 1, 1);
        }
      }

      // 5E. Foreground Parallax Biome Motes (fireflies, autumn leaves, crystal spores, snow)
      const motes = helpers.getFgMotes();
      const spanW = W + 80;
      const spanH = H + 80;
      for (let i = 0; i < motes.length; i++) {
        const m = motes[i];
        if (biome === 'frost') {
          const px = mod(m.x - camX * 1.18 + Math.sin(time * 0.9 + m.phase) * 28, spanW) - 40;
          const py = mod(m.y - camY * 1.18 + time * m.snowFall, spanH) - 40;
          this._drawCircleSDF(px, py, m.snowSize * 1.4, m.snowSize * 1.4, 0.92, 0.97, 1.0, 0.62, -1.6, true);
        } else if (biome === 'autumn') {
          const px = mod(m.x - camX * 1.18 + time * m.vx, spanW) - 40;
          const py = mod(m.y - camY * 1.18 + time * (m.vy + 18) + Math.sin(time * 1.8 + m.phase) * 14, spanH) - 40;
          const lc = getColorRGB(m.leafColor || '#f2a829');
          this._setBlend('normal');
          this._drawTexRect(this.stamps.leaf, px, py, m.leafSize * 2.1, m.leafSize * 1.45, 0.5, time * m.spinSpeed + m.phase, false, lc[0], lc[1], lc[2], 0.78, 0, 0, 0, 1, 1);
        } else if (biome === 'crystal') {
          const px = mod(m.x - camX * 1.18 + Math.sin(time * 0.7 + m.phase) * 24, spanW) - 40;
          const py = mod(m.y - camY * 1.18 - time * (12 + m.r * 3), spanH) - 40;
          const sc = getColorRGB(m.sporeColor || '#5cf8ff');
          const tw = 0.4 + 0.6 * Math.abs(Math.sin(time * 2.3 + m.phase));
          this._drawCircleSDF(px, py, m.r * 2.2, m.r * 2.2, sc[0], sc[1], sc[2], 0.52 * tw, -1.8, true);
        } else {
          const px = mod(m.x - camX * 1.18 + time * m.vx, spanW) - 40;
          const py = mod(m.y - camY * 1.18 + time * m.vy + Math.sin(time * 1.4 + m.phase) * 16, spanH) - 40;
          const tw = 0.42 + 0.58 * Math.abs(Math.sin(time * 2.6 + m.phase));
          const tc = getColorRGB(m.kind === 'firefly' ? '#ffe87c' : m.tint);
          this._drawCircleSDF(px, py, m.r * 2.1, m.r * 2.1, tc[0], tc[1], tc[2], (m.kind === 'firefly' ? 0.65 : 0.42) * tw, -1.8, true);
        }
      }

      // Ultra: 2nd nearer depth-of-field bokeh weather layer (1.46x parallax) for true Ghibli atmosphere!
      if (this.qLevel >= 2 && motes.length > 0) {
        const bSpanW = W + 160;
        const bSpanH = H + 160;
        const step = Math.max(2, Math.floor(motes.length / 14));
        for (let i = 0; i < motes.length; i += step) {
          const m = motes[i];
          const px = mod(m.x * 1.37 - camX * 1.46 + time * (m.vx * 1.25 + (biome === 'frost' ? 14 : 6)) + Math.sin(time * 0.8 + m.phase) * 32, bSpanW) - 80;
          const py = mod(m.y * 1.29 - camY * 1.46 + time * (biome === 'frost' ? m.snowFall * 1.35 : biome === 'crystal' ? -18 : (m.vy + 10)), bSpanH) - 80;
          const tw = 0.35 + 0.65 * Math.abs(Math.sin(time * 1.9 + m.phase * 1.3));
          if (biome === 'frost') {
            this._drawCircleSDF(px, py, m.snowSize * 3.1, m.snowSize * 3.1, 0.86, 0.96, 1.0, 0.24 * tw, -2.4, true);
          } else if (biome === 'autumn') {
            const lc = getColorRGB(m.leafColor || '#ffae3c');
            this._drawCircleSDF(px, py, 9 + (i % 5) * 2.4, 9 + (i % 5) * 2.4, lc[0], lc[1], lc[2], 0.18 * tw, -2.5, true);
          } else if (biome === 'crystal') {
            const sc = getColorRGB(m.sporeColor || '#5cf8ff');
            this._drawCircleSDF(px, py, 10 + (i % 4) * 3.0, 10 + (i % 4) * 3.0, sc[0], sc[1], sc[2], 0.22 * tw, -2.4, true);
          } else if (biome === 'sky') {
            this._drawCircleSDF(px, py, 9 + (i % 4) * 2.8, 9 + (i % 4) * 2.8, 1.0, 0.92, 0.64, 0.22 * tw, -2.4, true);
          } else {
            // Meadow: soft warm golden out-of-focus foreground fireflies & sunlit pollen
            this._drawCircleSDF(px, py, 9 + (i % 4) * 3.2, 9 + (i % 4) * 3.2, 1.0, 0.93, 0.56, 0.23 * tw, -2.4, true);
          }
        }
      }
    }

    _renderZoneTintGL(engine, vfx, W, H, biome) {
      const r = engine.run;
      if (!r || !vfx || typeof vfx.evalBiomeArchitecture !== 'function') return;
      const pl = r.player;
      const arch = vfx.evalBiomeArchitecture(pl.x, pl.y, biome);
      let t0 = 0, t1 = 0, t2 = 0, t3 = 0;
      const kind = arch.kind;
      if (biome === 'meadow') {
        if (kind === 'bridge') { t0 = 255; t1 = 214; t2 = 140; t3 = 0.10; }
        else if (kind === 'road') { t0 = 255; t1 = 236; t2 = 190; t3 = 0.05; }
      } else if (biome === 'autumn') {
        if (kind === 'road') { t0 = 255; t1 = 168; t2 = 70; t3 = 0.08; }
        else { t0 = 120; t1 = 70; t2 = 30; t3 = 0.045; }
      } else if (biome === 'crystal') {
        if (kind === 'bridge') { t0 = 90; t1 = 230; t2 = 255; t3 = 0.12; }
        else { t0 = 150; t1 = 110; t2 = 255; t3 = 0.05; }
      } else if (biome === 'frost') {
        if (kind === 'bridge') { t0 = 210; t1 = 245; t2 = 255; t3 = 0.12; }
      } else if (biome === 'sky') {
        if (kind === 'bridge') { t0 = 255; t1 = 222; t2 = 140; t3 = 0.12; }
        else { t0 = 255; t1 = 240; t2 = 220; t3 = 0.03; }
      }
      const z = r.zoneTint || (r.zoneTint = [0, 0, 0, 0]);
      const k = 1 - Math.exp(-2.6 * Math.min(0.1, engine._lastFrameDt || 0.016));
      const tg = [t0, t1, t2, t3];
      for (let i = 0; i < 4; i++) {
        const kk = i < 3 && z[3] < 0.01 ? 1 : k;
        z[i] += (tg[i] - z[i]) * kk;
      }
      if (z[3] < 0.004) return;
      this._setBlend('normal');
      this._pushQuadRaw(0, 0, W, 0, 0, H, W, H, -1, -1, 1, 1, z[0] / 255, z[1] / 255, z[2] / 255, z[3], 0, 0, 3);
    }

    _renderEdgeIndicatorsGL(r, assets, W, H, camX, camY) {
      const margin = 46;
      const drawInd = (tx, ty, stampKey, assetKey, color) => {
        const sx = tx - camX + W * 0.5;
        const sy = ty - camY + H * 0.5;
        if (sx >= 24 && sx <= W - 24 && sy >= 24 && sy <= H - 24) return;
        const ang = Math.atan2(sy - H * 0.5, sx - W * 0.5);
        const ix = clamp(W * 0.5 + Math.cos(ang) * (W * 0.5 - margin), margin, W - margin);
        const iy = clamp(H * 0.5 + Math.sin(ang) * (H * 0.5 - margin), margin + 36, H - margin);
        this._setBlend('normal');
        const rgb = getColorRGB(color);
        const img = (assets && assetKey) ? assets[assetKey] : null;
        if (isImageReady(img)) {
          this._drawCircleSDF(ix, iy, 21, 21, 0.06, 0.08, 0.14, 0.88, 0, false);
          this._drawCircleSDF(ix, iy, 21, 21, rgb[0], rgb[1], rgb[2], 0.96, 0.84, false);
          const sz = this._fitSize(img, 29);
          this._drawTexRect(this._getImgTex(img, false), ix, iy, sz.w, sz.h, 0.5, 0, false, 1, 1, 1, 1, 0, 0, 0, 1, 1);
        } else {
          const st = this.stamps[stampKey];
          if (st) this._drawTexRect(st, ix, iy, 40, 40, 0.5, 0, false, 1, 1, 1, 1, 0, 0, 0, 1, 1);
        }
        this._drawCircleSDF(ix + Math.cos(ang) * 24, iy + Math.sin(ang) * 24, 5, 5, rgb[0], rgb[1], rgb[2], 0.95, 0, false);
      };
      if (r.shrine) drawInd(r.shrine.x, r.shrine.y, 'edge_shrine', 'prop_autumn_shrine', '#7aeaff');
      if (r.merchant) drawInd(r.merchant.x, r.merchant.y, 'edge_merchant', 'npc_badger_merchant', '#58f29c');
      if (r.pactAltar) drawInd(r.pactAltar.x, r.pactAltar.y, 'edge_pact', 'prop_pact_altar', '#c084fc');
      for (let i = 0; i < r.chests.length; i++) drawInd(r.chests[i].x, r.chests[i].y, 'edge_chest', 'prop_chest', '#ffd966');
      if (r.activeBoss && r.activeBoss.hp > 0) {
        drawInd(r.activeBoss.x, r.activeBoss.y, 'edge_boss', r.activeBoss.def && r.activeBoss.def.asset, '#ff6b7a');
      }
    }

    _renderJoystickGL(pointer) {
      if (!pointer || !pointer.active) return;
      this._drawCircleSDF(pointer.originX, pointer.originY, 52, 52, 1.0, 0.91, 0.63, 0.36, 0.93, false);
      this._drawCircleSDF(pointer.originX, pointer.originY, 52, 52, 1.0, 0.91, 0.63, 0.08, 0, false);
      this._drawCircleSDF(pointer.originX + pointer.dx * 46, pointer.originY + pointer.dy * 46, 20, 20, 1.0, 0.88, 0.51, 0.55, 0, false);
    }

    getStats() {
      return {
        backend: this.lost ? 'webgl2-lost' : 'webgl2',
        quality: this.quality,
        drawCalls: this.stats.drawCalls,
        quads: this.stats.quads,
        texturesUploaded: this.stats.texturesUploaded
      };
    }

    destroy() {
      if (this.canvas) {
        this.canvas.removeEventListener('webglcontextlost', this._onContextLost);
        this.canvas.removeEventListener('webglcontextrestored', this._onContextRestored);
      }
    }
  }

  function createRenderer(canvas) {
    if (!canvas || typeof canvas.getContext !== 'function') return null;
    try {
      return new LisekWebGLRenderer(canvas);
    } catch (_) {
      return null;
    }
  }

  global.LisekWebGL = {
    createRenderer
  };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = global.LisekWebGL;
  }
})(typeof window !== 'undefined' ? window : globalThis);

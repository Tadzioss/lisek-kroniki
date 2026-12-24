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
        vec2 refractOff = vec2(w1, w2) * 3.6;

        // Layer 1: Submerged painted mossy riverbed pebbles with gentle refraction
        vec2 bedUv = (world + refractOff) / 272.0;
        vec3 bedCol = texture(u_subTex, bedUv).rgb;

        // Layer 2: Flowing sunlit current drifting smoothly along stream tangent
        vec2 flowWorld = world - tanDir * (u_time * 24.0) + nrm * sin(u_time * 1.25 + world.x * 0.018 + world.y * 0.015) * 4.5;
        vec3 flowCol = texture(u_subTex, flowWorld / 256.0).rgb;
        vec3 waterCol = mix(bedCol, flowCol, 0.28);

        // Rich Studio Ghibli emerald-turquoise deep center channel
        float centerDepth = 1.0 - smoothstep(0.0, 44.0, dist);
        waterCol = mix(waterCol, vec3(0.11, 0.58, 0.64), centerDepth * 0.26);

        // Animated sparkling watercolor surface caustic glints
        float caust1 = sin(dot(world, tanDir) * 0.052 - u_time * 2.3 + sin(dot(world, nrm) * 0.082) * 1.8);
        float caust2 = cos(world.x * 0.046 - world.y * 0.051 + u_time * 1.80);
        float glint = smoothstep(0.64, 0.97, caust1 * caust2) * (1.0 - smoothstep(32.0, 56.0, dist));
        waterCol += vec3(0.78, 0.98, 0.96) * glint * 0.24;

        // Directional top-left overhanging grassy bank shadow + warm translucent sunlit opposite shallows!
        float inFromBank = max(0.0, halfW - dist);
        float shDeep = 1.0 - smoothstep(0.0, 14.0, inFromBank);
        float shSoft = 1.0 - smoothstep(0.0, 28.0, inFromBank);
        float shadowStrength = shDeep * (0.14 + 0.44 * shadeSide) + shSoft * (0.05 + 0.16 * shadeSide);
        waterCol = mix(waterCol, vec3(0.045, 0.165, 0.165), shadowStrength);

        // Warm golden-olive shallow translucency along sunlit (bottom-right) bank
        float shallowSun = (1.0 - shadeSide) * (1.0 - smoothstep(0.0, 14.0, inFromBank));
        waterCol = mix(waterCol, vec3(0.38, 0.56, 0.44), shallowSun * 0.34);

        // Delicate moving frothy shoreline hairline (brighter on sunlit edge)
        float foamWave = sin(dot(world, tanDir) * 0.085 - u_time * 2.9) * 1.2;
        float foam = exp(-pow((inFromBank - 2.8 + foamWave) * 0.68, 2.0));
        waterCol = mix(waterCol, vec3(0.86, 0.98, 0.96), foam * (0.24 + 0.18 * (1.0 - shadeSide)));

        float waterMask = 1.0 - smoothstep(halfW - 2.6, halfW + 1.8, dist);
        col = mix(col, waterCol, waterMask);
      }
      outColor = vec4(col, 1.0);
      return;
    }
    outColor = vec4(ground, 1.0);
    return;
  }

  // ---- FROST: Live GPU Organic Glacial Crevasses + Aurora Abyss ----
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
        // Drifting aurora shimmer deep inside crevasse
        float aur = 0.5 + 0.5 * sin(world.x * 0.012 + world.y * 0.015 + u_time * 1.4);
        float centerA = 1.0 - smoothstep(0.0, 38.0, dist);
        abyssCol += vec3(0.18, 0.86, 0.82) * centerA * (0.11 + 0.09 * aur);
        // Directional glacial cliff overhang shadow
        float inFromEdge = max(0.0, halfW - dist);
        float shDeep = 1.0 - smoothstep(0.0, 15.0, inFromEdge);
        float shSoft = 1.0 - smoothstep(0.0, 30.0, inFromEdge);
        abyssCol = mix(abyssCol, vec3(0.018, 0.048, 0.115), shDeep * (0.34 + 0.40 * shadeSide) + shSoft * (0.10 + 0.18 * shadeSide));

        float mask = 1.0 - smoothstep(halfW - 2.2, halfW + 1.5, dist);
        col = mix(col, abyssCol, mask);
      }
      outColor = vec4(col, 1.0);
      return;
    }
    outColor = vec4(ground, 1.0);
    return;
  }

  // ---- CRYSTAL: Varied Octagonal Caverns + Merged Mega-Halls + Abyss ----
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
      float rimDark = smoothstep(-10.0, 0.0, minD);
      col = mix(col, vec3(0.04, 0.08, 0.13), rimDark * 0.85);
      float rimSlate = exp(-pow((minD + 3.2) * 0.36, 2.0));
      col = mix(col, vec3(0.22, 0.36, 0.42), rimSlate * 0.80);
      float rimGlow = exp(-pow((minD + 5.8) * 0.55, 2.0));
      col += vec3(0.32, 0.88, 0.98) * rimGlow * 0.32;
      if (minD > 0.0) {
        // Soft transition into chasm
        vec3 chasmBase = vec3(0.035, 0.040, 0.130);
        col = mix(col, chasmBase, smoothstep(0.0, 4.0, minD));
      }
      outColor = vec4(col, 1.0);
      return;
    } else {
      // Deep glowing underground chasm with cliff shadow & drifting crystal spores
      float depth = clamp(minD / 240.0, 0.0, 1.0);
      vec3 chasm = mix(vec3(0.095, 0.118, 0.280), vec3(0.030, 0.032, 0.115), depth);
      // Cliff overhang shadow
      float cliffSh = 1.0 - smoothstep(0.0, 34.0, minD);
      chasm = mix(chasm, vec3(0.008, 0.010, 0.045), cliffSh * 0.72);
      // Twinkling distant crystals / spores in parallax abyss
      vec2 sp = (world - u_camPos * 0.35) / 145.0;
      vec2 cellId = floor(sp);
      vec2 f = fract(sp) - 0.5;
      float rnd = hash21(cellId);
      if (rnd > 0.62) {
        vec2 offs = vec2(hash21(cellId + 7.1) - 0.5, hash21(cellId + 19.3) - 0.5) * 0.55;
        float dd = length(f - offs);
        float tw = 0.45 + 0.55 * sin(u_time * 2.2 + rnd * 25.0);
        vec3 gemCol = rnd > 0.82 ? vec3(0.68, 0.52, 1.0) : vec3(0.42, 0.92, 1.0);
        chasm += gemCol * exp(-dd * dd * 38.0) * tw * 0.55 * smoothstep(10.0, 40.0, minD);
      }
      outColor = vec4(chasm, 1.0);
      return;
    }
  }

  // ---- SKY CITADEL: 2-Pass Rendering (Pass 1 = Twilight Void+Stars, Pass 2 = Floating Marble Islands) ----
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
      // Twilight indigo-violet abyss + soft underside shadows + parallax stars (clouds batch draws right after!)
      float glow = 1.0 - smoothstep(0.0, 260.0, max(0.0, minD));
      vec3 sky = mix(vec3(0.255, 0.224, 0.498), vec3(0.515, 0.435, 0.755), glow * 0.72);
      float sh = 1.0 - smoothstep(-10.0, 38.0, minShadowD);
      sky = mix(sky, vec3(0.11, 0.07, 0.26), sh * 0.38);

      // Parallax twinkling stars
      vec2 sp = (world - u_camPos * 0.45) / 110.0;
      vec2 cid = floor(sp);
      vec2 f = fract(sp) - 0.5;
      float r = hash21(cid);
      if (r > 0.56) {
        vec2 offs = vec2(hash21(cid + 3.7) - 0.5, hash21(cid + 11.9) - 0.5) * 0.65;
        vec2 dp = f - offs;
        float tw = 0.45 + 0.55 * sin(u_time * 2.6 + r * 31.0);
        float core = exp(-dot(dp, dp) * 90.0);
        float crossS = exp(-abs(dp.x) * 32.0 - abs(dp.y) * 9.0) + exp(-abs(dp.y) * 32.0 - abs(dp.x) * 9.0);
        vec3 stCol = r > 0.80 ? vec3(1.0, 0.91, 0.62) : vec3(0.89, 0.93, 1.0);
        sky += stCol * (core * 0.85 + crossS * 0.35) * tw;
      }
      outColor = vec4(sky, 1.0);
      return;
    }

    if (u_pass == 2) {
      if (minD > 9.5) discard;
      vec3 col = ground;
      // Sculpted ivory marble + double gold filigree cornice around every floating island!
      float outerDrop = smoothstep(3.5, 9.5, minD);
      float rimMask = 1.0 - smoothstep(4.5, 8.8, minD);
      float marble = exp(-pow((minD - 0.0) * 0.26, 2.0));
      float goldOut = exp(-pow((minD - 4.4) * 0.72, 2.0));
      float goldIn = exp(-pow((minD + 4.4) * 0.72, 2.0));

      col = mix(col, vec3(0.10, 0.08, 0.20), smoothstep(-6.0, 5.5, minD) * 0.55);
      col = mix(col, vec3(0.90, 0.86, 0.78), marble * 0.94);
      col = mix(col, vec3(0.88, 0.70, 0.36), clamp(goldOut * 0.92 + goldIn * 0.82, 0.0, 1.0));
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
layout(location = 3) in vec3 a_fx; // x=texSlot, y=fxParam(flash or innerR), z=mode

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
      // Soft radial glow/particle disc
      a = pow(clamp(1.0 - r, 0.0, 1.0), -innerR);
    } else if (innerR == 0.0) {
      // Crisp anti-aliased solid circle
      float fw = max(0.018, fwidth(r) * 1.25);
      a = 1.0 - smoothstep(1.0 - fw, 1.0, r);
    } else {
      // Crisp anti-aliased ring between innerR and 1.0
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

  // mode == 0: Premultiplied texture sprite + GPU hit-flash!
  int slot = int(v_fx.x + 0.5);
  vec4 tex = sampleSlot(slot, v_uv);
  if (tex.a <= 0.003) discard;

  vec3 rgb = tex.rgb * v_color.rgb;
  float flash = v_fx.y;
  if (flash > 0.01) {
    // Warm-white silhouette flash directly in GPU shader (zero offscreen tintCanvas!)
    vec3 flashTint = vec3(1.0, 0.985, 0.91) * tex.a;
    rgb = mix(rgb, flashTint * (1.0 + flash * 0.45), clamp(flash * 0.88, 0.0, 1.0));
  }
  float outA = tex.a * v_color.a;
  outColor = vec4(rgb * v_color.a, outA);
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

      // GPU resources
      this.terrainProg = null;
      this.spriteProg = null;
      this.fsVao = null;
      this.fsVbo = null;
      this.spriteVao = null;
      this.spriteVbo = null;
      this.spriteIbo = null;

      // Offscreen 1/3-scale Lighting & Bloom FBOs
      this.lightW = 320;
      this.lightH = 180;
      this.lightFbo = null;
      this.lightTex = null;
      this.bloomFbo = null;
      this.bloomTex = null;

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
      this._groundItems = [];
      this._deferredGlows = []; // Flat stride-5: x, y, r, colorStr, alpha (eliminates blend switches in Y-sort!)

      // Frame telemetry
      this.stats = { backend: 'webgl2', drawCalls: 0, quads: 0, texturesUploaded: 0 };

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
        merges: gl.getUniformLocation(this.terrainProg, 'u_merges[0]')
      };

      this.spriteProg = this._linkProgram(SPRITE_VS, SPRITE_FS);
      this.sLoc = {
        invHalfSize: gl.getUniformLocation(this.spriteProg, 'u_invHalfSize'),
        offset: gl.getUniformLocation(this.spriteProg, 'u_offset'),
        tex: gl.getUniformLocation(this.spriteProg, 'u_tex[0]')
      };
      gl.useProgram(this.spriteProg);
      const slots = new Int32Array(16);
      for (let i = 0; i < 16; i++) slots[i] = i;
      gl.uniform1iv(this.sLoc.tex, slots);

      // 2. Fullscreen quad VAO for terrain pass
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

      // Fairytale autumn leaf stamp (tinted per leaf color)
      this.stamps.leaf = this._bakeStamp(32, 32, (g) => {
        g.fillStyle = '#ffffff';
        g.beginPath();
        g.moveTo(4, 16);
        g.quadraticCurveTo(14, 5, 28, 16);
        g.quadraticCurveTo(14, 27, 4, 16);
        g.closePath();
        g.fill();
        g.strokeStyle = 'rgba(0,0,0,0.22)';
        g.lineWidth = 1.2;
        g.beginPath();
        g.moveTo(6, 16); g.lineTo(24, 16);
        g.stroke();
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

      // Pre-bake crisp pickup stamps using existing LisekVFX art (100% identical visuals, 20x faster!)
      const vfx = global.LisekVFX;
      if (vfx && typeof vfx.drawPickup === 'function') {
        this.stamps.xp0 = this._bakeStamp(64, 64, (g) => { vfx.drawPickup(g, 'xp', 32, 34, 0, 0.3); });
        this.stamps.xp1 = this._bakeStamp(64, 64, (g) => { vfx.drawPickup(g, 'xp', 32, 34, 1, 0.3); });
        this.stamps.xp2 = this._bakeStamp(72, 72, (g) => { vfx.drawPickup(g, 'xp', 36, 38, 2, 0.3); });
        this.stamps.berry = this._bakeStamp(64, 64, (g) => { vfx.drawPickup(g, 'berry', 32, 34, 0, 0.3); });
        this.stamps.magnet = this._bakeStamp(72, 72, (g) => { vfx.drawPickup(g, 'magnet', 36, 38, 0, 0.3); });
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
          for (const k of ['orb', 'thorn', 'frost', 'star', 'spore']) {
            this.stamps['ep_' + k] = this._bakeStamp(48, 48, (g) => {
              vfx.drawEnemyProjectile(g, { kind: k, x: 24, y: 24, angle: 0, r: 10 }, 0.4);
            });
          }
        }
      }

      // Edge indicator icon stamps
      const edgeIcons = [
        ['edge_shrine', '⛩️', '#7aeaff'],
        ['edge_merchant', '🦡', '#58f29c'],
        ['edge_pact', '🔮', '#c084fc'],
        ['edge_chest', '🧰', '#ffd966'],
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

    resize(viewW, viewH, dpr) {
      this.viewW = Math.max(320, Math.round(viewW || 1280));
      this.viewH = Math.max(240, Math.round(viewH || 720));
      this.dpr = clamp(dpr || 1, 1, 2);
      if (!this.lost && this.gl) {
        this._initLightFbos(this.viewW, this.viewH);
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
        gl.blendFunc(gl.ONE, gl.ONE);
      } else if (mode === 'multiply') {
        gl.blendFunc(gl.DST_COLOR, gl.ONE_MINUS_SRC_ALPHA);
      } else {
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      }
    }

    _bindTarget(fbo, w, h, offX, offY) {
      this._flush();
      const gl = this.gl;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.viewport(0, 0, fbo ? w : Math.round(this.viewW * this.dpr), fbo ? h : Math.round(this.viewH * this.dpr));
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

    _drawTexRect(tex, cx, cy, w, h, anchorY, rot, flipX, r, g, b, a, flash, u0, v0, u1, v1) {
      if (a <= 0.003 || !tex) return;
      const slot = this._assignSlot(tex);
      const lx0 = -w * 0.5;
      const lx1 = w * 0.5;
      const ly0 = -h * anchorY;
      const ly1 = h * (1 - anchorY);
      const su0 = flipX ? u1 : u0;
      const su1 = flipX ? u0 : u1;

      if (!rot) {
        this._pushQuadRaw(
          cx + lx0, cy + ly0, cx + lx1, cy + ly0,
          cx + lx0, cy + ly1, cx + lx1, cy + ly1,
          su0, v0, su1, v1, r, g, b, a, slot, flash || 0, 0
        );
      } else {
        const c = Math.cos(rot);
        const s = Math.sin(rot);
        this._pushQuadRaw(
          cx + lx0 * c - ly0 * s, cy + lx0 * s + ly0 * c,
          cx + lx1 * c - ly0 * s, cy + lx1 * s + ly0 * c,
          cx + lx0 * c - ly1 * s, cy + lx0 * s + ly1 * c,
          cx + lx1 * c - ly1 * s, cy + lx1 * s + ly1 * c,
          su0, v0, su1, v1, r, g, b, a, slot, flash || 0, 0
        );
      }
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

    _drawCircleSDF(cx, cy, rx, ry, r, g, b, a, innerR, additive) {
      if (a <= 0.003 || rx <= 0.5 || ry <= 0.5) return;
      this._setBlend(additive ? 'additive' : 'normal');
      this._pushQuadRaw(
        cx - rx, cy - ry, cx + rx, cy - ry,
        cx - rx, cy + ry, cx + rx, cy + ry,
        -1, -1, 1, 1, r, g, b, a, 0, innerR, 2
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

    // ------------------------------------------------------------------------
    // TERRAIN / BIOME FULLSCREEN SHADER PASS (1 DRAW CALL!)
    // ------------------------------------------------------------------------
    _drawTerrainPass(bgImg, subImg, biomeId, passMode, camX, camY, W, H, time, cellCount, mergeCount) {
      this._flush();
      const gl = this.gl;
      gl.useProgram(this.terrainProg);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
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

      gl.bindVertexArray(this.fsVao);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.bindVertexArray(null);
      if (passMode !== 2) gl.enable(gl.BLEND);
      this.blendMode = 'normal';
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      this.stats.drawCalls++;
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
      this._drawTerrainPass(assets.bg_meadow, assets.arch_water_meadow, 1, 0, time * 18, time * 8, W, H, time, 0, 0);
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
      const spellAlpha = helpers ? helpers.getSpellOpacity() : 1.0;

      const biomeId = biome === 'meadow' ? 0 : biome === 'autumn' ? 1 : biome === 'crystal' ? 2 : biome === 'frost' ? 3 : 4;
      const subImg = biome === 'frost' ? A.arch_abyss_frost : A.arch_water_meadow;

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
        // Sky Pass 1a: Twilight void + stars
        this._drawTerrainPass(bgImg, subImg, 4, 1, camX, camY, W, H, time, cellCount, 0);
        // Sky Pass 1b: Painted Studio Ghibli clouds drifting beneath floating islands!
        this._bindTarget(null, W, H, W * 0.5 - camX, H * 0.5 - camY);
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
                this._drawTexRect(cloudTex, clx, cly, cw, cw * aspect, 0.5, 0, ((cx + cy + k) & 1) === 1, 1, 0.96, 1, 0.54, 0, 0, 0, 1, 1);
              }
            }
          }
        }
        // Sky Pass 1c: Floating marble island tops & golden cornice rims
        this._drawTerrainPass(bgImg, subImg, 4, 2, camX, camY, W, H, time, cellCount, 0);
      } else {
        this._drawTerrainPass(bgImg, subImg, biomeId, 0, camX, camY, W, H, time, cellCount, mergeCount);
      }

      // ---- PASS 2: WORLD SPACE BATCHING ----
      this._bindTarget(null, W, H, W * 0.5 - camX, H * 0.5 - camY);

      // 2A. Shared Biome Ground Architecture (bridges, bank boulders, autumn plazas & stepping stones)
      this._groundItems.length = 0;
      if (layout) {
        layout.collectBiomeGroundItems(biome, camX, camY, W, H, A, this._groundItems, lights, time);
      }
      // Draw shadows + opaque ground architecture sprites first (zero blend-mode thrashing!)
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
          this._drawTexRect(tex, it.x, it.y, it.w, it.h, 0.5, it.rot || 0, !!it.flipX, 1, 1, 1, it.alpha !== undefined ? it.alpha : 1, 0, 0, 0, 1, 1);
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

      // 2C. Runic Shrine Circle
      if (r.shrine) {
        const sh = r.shrine;
        const col = sh.playerInside ? [1.0, 0.88, 0.42] : [0.48, 0.92, 1.0];
        this._drawCircleSDF(sh.x, sh.y, sh.radius, sh.radius, col[0], col[1], col[2], 0.55, 0.94, true);
        this._drawCircleSDF(sh.x, sh.y, sh.radius * (0.25 + 0.75 * sh.progress), sh.radius * (0.25 + 0.75 * sh.progress), col[0], col[1], col[2], 0.24, -1.6, true);
        lights.push({ x: sh.x, y: sh.y, r: 185, color: sh.playerInside ? '#ffe066' : '#7aeaff', intensity: 1.0 });
      }

      // 2D. Fire Pools, Starfall Telegraphs, Boss Telegraphs, Evolution Auras, Ultimates, Shockwaves
      for (let i = 0; i < r.firePools.length; i++) {
        const fp = r.firePools[i];
        const a = clamp(fp.life / Math.min(1.0, fp.maxLife), 0, 1) * spellAlpha;
        const pulse = 0.92 + 0.08 * Math.sin(time * 9 + fp.x);
        const col = fp.evolved ? [1.0, 0.38, 0.26] : [1.0, 0.56, 0.20];
        this._drawCircleSDF(fp.x, fp.y, fp.radius * pulse, fp.radius * 0.82 * pulse, col[0], col[1], col[2], a * 0.48, -1.4, true);
        this._drawCircleSDF(fp.x, fp.y, fp.radius * 0.96, fp.radius * 0.78, 1.0, 0.86, 0.45, a * 0.55, 0.88, true);
        lights.push({ x: fp.x, y: fp.y, r: fp.radius * 1.45, color: fp.evolved ? '#ff6452' : '#ff8c3b', intensity: 0.85 * a });
      }

      for (let i = 0; i < r.starfalls.length; i++) {
        const sf = r.starfalls[i];
        if (!sf.impacted) {
          const p = clamp(sf.t / sf.delay, 0, 1);
          this._drawCircleSDF(sf.x, sf.y, sf.radius, sf.radius, 1.0, 0.88, 0.44, (0.35 + 0.45 * p) * spellAlpha, 0.92, true);
          this._drawCircleSDF(sf.x, sf.y, sf.radius * p, sf.radius * p, 1.0, 0.94, 0.65, 0.22 * spellAlpha, -1.3, true);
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

      if (r.ult && r.ult.active) {
        const u = r.ult;
        const p = clamp(1 - u.activeTimeLeft / Math.max(0.1, u.activeDuration), 0, 1);
        const ux = r.fox.id === 'star' ? u.originX : pl.x;
        const uy = r.fox.id === 'star' ? u.originY : pl.y;
        const urad = r.fox.id === 'star' ? 460 : r.fox.id === 'frost' ? 440 : r.fox.id === 'autumn' ? (215 * r.stats.areaMult) : 340;
        const uRgb = getColorRGB(u.def.color || '#ffe484');
        this._drawCircleSDF(ux, uy, urad, urad, uRgb[0], uRgb[1], uRgb[2], (0.34 + 0.16 * Math.sin(time * 9)) * spellAlpha, 0.94, true);
        this._drawCircleSDF(ux, uy, urad * 0.85, urad * 0.85, uRgb[0], uRgb[1], uRgb[2], 0.18 * (1 - p * 0.5) * spellAlpha, -1.8, true);
        lights.push({ x: ux, y: uy, r: Math.min(420, urad), color: u.def.color || '#ffe484', intensity: 1.25 });
      }

      for (let i = 0; i < r.shockwaves.length; i++) {
        const sw = r.shockwaves[i];
        if (sw.t < 0) continue;
        const p = clamp(sw.t / sw.dur, 0, 1);
        const inv = 1 - p;
        const rad = sw.radius * (0.22 + 0.78 * p);
        const col = sw.kind === 'harp' ? (sw.evolved ? [1.0, 0.86, 0.38] : [1.0, 0.92, 0.56])
          : sw.kind === 'oak_root' ? [0.55, 1.0, 0.44]
          : sw.kind === 'synergy_nova' ? getColorRGB(sw.color || '#ffe28c')
          : [0.52, 0.92, 1.0];
        this._drawCircleSDF(sw.x, sw.y, rad, rad, col[0], col[1], col[2], inv * 0.78 * spellAlpha, clamp(0.84 + p * 0.10, 0.75, 0.96), true);
        this._drawCircleSDF(sw.x, sw.y, rad * 0.92, rad * 0.92, col[0], col[1], col[2], inv * 0.18 * spellAlpha, -1.5, true);
        if (sw.kind === 'synergy_nova') {
          lights.push({ x: sw.x, y: sw.y, r: sw.radius * 1.3, color: sw.color || '#ffe28c', intensity: 0.9 * inv });
        }
      }

      // 2E. Pickups (100% pre-baked GL stamps -> 1 single draw call for hundreds of XP gems!)
      this._setBlend('normal');
      for (let i = 0; i < r.pickups.length; i++) {
        const pk = r.pickups[i];
        if (pk.x < worldLeft || pk.x > worldRight || pk.y < worldTop || pk.y > worldBottom) continue;
        const bob = Math.sin(time * 4.4 + pk.x * 0.05 + pk.y * 0.03) * 3.0;
        let stTex = this.stamps.xp0;
        let sz = 44;
        if (pk.type === 'stardust') {
          stTex = this.stamps.xp2; sz = 54;
          lights.push({ x: pk.x, y: pk.y, r: 52, color: '#ffe46b', intensity: 0.65 });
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
        } else if (item.kind === 'clone') {
          this._drawMoonCloneGL(engine, item.mc, time);
        } else if (item.kind === 'ult_clone') {
          const img = A[r.fox.asset];
          if (isImageReady(img)) {
            const sz = this._fitSize(img, 64);
            this._drawSpriteEntityGL(img, item.cl.x, item.cl.y, sz.w, sz.h, {
              facing: pl.facing, hopY: 6 + Math.sin(time * 12) * 3, alpha: 0.82,
              glowColor: '#c2d8ff', glowRadius: 42, time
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
        const col = lvl >= 6 ? '#ffb84d' : '#ffe066';
        for (let i = 0; i < r._currentFireflyOrbs.length; i++) {
          const orb = r._currentFireflyOrbs[i];
          this._drawRibbon(r.fireflyTrails[i], orb.x, orb.y, lvl >= 6 ? 12 : 9, col, '#ffffff', 0.85 * spellAlpha);
          this._drawGlow(orb.x, orb.y, lvl >= 6 ? 26 : 20, col, 0.72 * spellAlpha);
          this._setBlend('additive');
          this._drawTexRect(this.stamps.sparkle, orb.x, orb.y, 18, 18, 0.5, time * 4 + i, false, 1, 0.98, 0.86, 0.95 * spellAlpha, 0, 0, 0, 1, 1);
          lights.push({ x: orb.x, y: orb.y, r: 75, color: col, intensity: 0.75 });
        }
      }

      for (let i = 0; i < r.bees.length; i++) {
        const bee = r.bees[i];
        this._drawRibbon(bee.trail, bee.x, bee.y, 6, '#ffd858', '#fff8d4', 0.65 * spellAlpha);
        this._setBlend('normal');
        this._drawTexRect(this.stamps.bee, bee.x, bee.y, 34, 34, 0.5, bee.angle, false, 1, 1, 1, spellAlpha, 0, 0, 0, 1, 1);
      }

      for (let i = 0; i < r.playerProjectiles.length; i++) {
        const pr = r.playerProjectiles[i];
        if (pr.kind === 'boomerang') {
          const evo = pr.level >= 6;
          this._drawRibbon(pr.trail, pr.x, pr.y, evo ? 14 : 10, evo ? '#ff9d3b' : '#7ae8ff', '#ffffff', 0.7 * spellAlpha);
          this._setBlend('normal');
          const bt = evo ? this.stamps.boomerang_evo : this.stamps.boomerang;
          this._drawTexRect(bt, pr.x, pr.y, evo ? 56 : 48, evo ? 56 : 48, 0.5, pr.spin, false, 1, 1, 1, spellAlpha, 0, 0, 0, 1, 1);
        } else if (pr.kind === 'acorn') {
          this._drawRibbon(pr.trail, pr.x, pr.y, 6, '#d9984a', '#ffe8b4', 0.55 * spellAlpha);
          this._setBlend('normal');
          this._drawTexRect(this.stamps.acorn, pr.x, pr.y, 30, 30, 0.5, pr.angle, false, 1, 1, 1, spellAlpha, 0, 0, 0, 1, 1);
        } else if (pr.kind === 'lantern') {
          this._setBlend('normal');
          const lt = pr.evolved ? this.stamps.lantern_evo : this.stamps.lantern;
          this._drawTexRect(lt, pr.x, pr.y, pr.evolved ? 48 : 42, pr.evolved ? 48 : 42, 0.5, pr.angle * 0.25, false, 1, 1, 1, spellAlpha, 0, 0, 0, 1, 1);
          lights.push({ x: pr.x, y: pr.y, r: 95, color: '#ff9642', intensity: 0.85 });
        } else if (pr.kind === 'crescent') {
          const lifeA = clamp(pr.life / pr.maxLife, 0, 1) * spellAlpha;
          this._setBlend('additive');
          const sz = Math.max(48, (pr.radius || 32) * 2.5);
          this._drawTexRect(this.stamps.crescent, pr.x, pr.y, sz, sz, 0.5, pr.angle, false, 1, 1, 1, lifeA, 0, 0, 0, 1, 1);
        } else if (pr.kind === 'comet') {
          const col = pr.evolved ? '#ff6238' : '#ff9852';
          this._drawRibbon(pr.trail, pr.x, pr.y, (pr.radius || 18) * 1.15, col, '#fff4b8', 0.85 * spellAlpha);
          this._drawGlow(pr.x, pr.y, (pr.radius || 18) * (pr.evolved ? 2.8 : 2.2), col, 0.72 * spellAlpha);
          this._setBlend('additive');
          this._drawTexRect(this.stamps.sparkle, pr.x, pr.y, (pr.radius || 18) * 2.4, (pr.radius || 18) * 2.4, 0.5, time * 5.2, false, 1, 0.96, 0.82, 0.9 * spellAlpha, 0, 0, 0, 1, 1);
          lights.push({ x: pr.x, y: pr.y, r: pr.evolved ? 130 : 100, color: '#ff9648', intensity: 0.95 });
        } else {
          const col = pr.kind === 'cyclonePetal' ? [1.0, 0.61, 0.26] : [1.0, 0.91, 0.47];
          this._drawCircleSDF(pr.x, pr.y, pr.radius * 0.72, pr.radius * 0.72, col[0], col[1], col[2], spellAlpha, 0, true);
          this._drawCircleSDF(pr.x, pr.y, pr.radius * 0.34, pr.radius * 0.34, 1, 1, 1, spellAlpha, 0, true);
        }
      }

      for (let i = 0; i < r.starfalls.length; i++) {
        const sf = r.starfalls[i];
        if (sf.impacted) {
          const p = clamp(sf.t / sf.impactDur, 0, 1);
          const inv = 1 - p;
          const rad = sf.radius * (0.35 + 0.75 * p);
          this._drawGlow(sf.x, sf.y, rad * 1.35, '#ffe47a', inv * 0.78 * spellAlpha);
          this._drawCircleSDF(sf.x, sf.y, rad, rad, 1.0, 0.94, 0.65, inv * 0.88 * spellAlpha, 0.82, true);
          this._setBlend('additive');
          this._drawTexRect(this.stamps.sparkle, sf.x, sf.y, rad * 1.4, rad * 1.4, 0.5, p * 2.5, false, 1, 0.98, 0.86, inv * 0.9 * spellAlpha, 0, 0, 0, 1, 1);
          lights.push({ x: sf.x, y: sf.y, r: sf.radius * 1.5, color: '#ffe47a', intensity: 1.1 * inv });
        }
      }

      for (let i = 0; i < r.lightningBolts.length; i++) {
        const b = r.lightningBolts[i];
        const pts = b.points;
        if (!pts || pts.length < 2) continue;
        const a = clamp(b.alpha || 0, 0, 1) * spellAlpha;
        for (let k = 0; k < pts.length - 1; k++) {
          this._drawLineQuad(pts[k].x, pts[k].y, pts[k + 1].x, pts[k + 1].y, 11, 0.44, 0.88, 1.0, a * 0.42, true);
          this._drawLineQuad(pts[k].x, pts[k].y, pts[k + 1].x, pts[k + 1].y, 3.4, 0.94, 0.99, 1.0, a * 0.96, true);
        }
      }

      if (r.prismBeams) {
        for (let i = 0; i < r.prismBeams.length; i++) {
          const pb = r.prismBeams[i];
          const a = clamp(pb.alpha || 0, 0, 1) * spellAlpha;
          const w = Math.max(6, pb.width || 22) * (0.65 + 0.35 * a);
          const col = pb.evolved ? [0.82, 0.62, 1.0] : [0.55, 0.96, 1.0];
          this._drawLineQuad(pb.x1, pb.y1, pb.x2, pb.y2, w * 1.6, col[0], col[1], col[2], a * 0.42, true);
          this._drawLineQuad(pb.x1, pb.y1, pb.x2, pb.y2, w * 0.45, 1, 1, 1, a * 0.94, true);
          this._setBlend('additive');
          this._drawTexRect(this.stamps.sparkle, pb.x2, pb.y2, w * 2.1, w * 2.1, 0.5, -time * 4, false, 0.72, 0.98, 1, a * 0.85, 0, 0, 0, 1, 1);
        }
      }

      // Enemy projectiles
      this._setBlend('normal');
      for (let i = 0; i < r.enemyProjectiles.length; i++) {
        const ep = r.enemyProjectiles[i];
        if (ep.x < worldLeft || ep.x > worldRight || ep.y < worldTop || ep.y > worldBottom) continue;
        const st = this.stamps['ep_' + ep.kind] || this.stamps.ep_orb;
        const sz = Math.max(24, (ep.r || 9) * 3.2);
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
      }

      // ALL particles in ONE additive WebGL2 batch!
      this._setBlend('additive');
      for (let i = 0; i < r.particles.length; i++) {
        const pt = r.particles[i];
        const a = clamp(pt.life / pt.maxLife, 0, 1);
        const rad = pt.size * (0.4 + 0.6 * a) * 1.35;
        const rgb = getColorRGB(pt.color);
        this._drawCircleSDF(pt.x, pt.y, rad, rad, rgb[0], rgb[1], rgb[2], a * 0.92, -1.6, true);
      }

      // ---- PASS 5: GPU 1/3-SCALE MULTIPLY LIGHTING + BLOOM FBO + GOD RAYS + MOTES ----
      if (helpers) {
        this._renderLightingFBO(W, H, camX, camY, time, dayProgress, bossActive, biome, lights, helpers);
      }

      // ---- PASS 6: FLOATING DAMAGE NUMBERS (Cached Dynamic GL Text Atlas — ZERO strokeText!) ----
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
      this._renderEdgeIndicatorsGL(r, W, H, camX, camY);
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
      if (sub === 'wall_h') {
        this._drawShadow(x, y - 14, w * 0.48, 28, 0.30);
        if (isImageReady(img)) {
          this._setBlend('normal');
          this._drawTexRect(this._getImgTex(img, false), x, y, w, h, 1.0, 0, !!flipX, 1, 1, 1, 1, 0, 0, 0, 1, 1);
        }
      } else if (sub === 'wall_v') {
        this._drawShadow(x + 4, y, w * 0.38, h * 0.47, 0.28);
        if (isImageReady(img)) {
          this._setBlend('normal');
          this._drawTexRect(this._getImgTex(img, false), x, y, w, h, 0.5, 0, !!flipX, 1, 1, 1, 1, 0, 0, 0, 1, 1);
        }
      } else if (sub === 'pillar') {
        this._drawShadow(x, y - 8, w * 0.44, 18, 0.34);
        if (isImageReady(img)) {
          this._setBlend('normal');
          this._drawTexRect(this._getImgTex(img, false), x, y, w, h, 1.0, 0, !!flipX, 1, 1, 1, 1, 0, 0, 0, 1, 1);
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

      if (spec.shadowR > 0) {
        const isTall = type === 'tree' || type === 'autumn_tree' || type === 'frost_pine' || type === 'sky_tree';
        const rx = spec.shadowR * s;
        this._drawShadow(x, y, rx, rx * (isTall ? 0.38 : 0.44), (isTall ? 0.38 : 0.30) * alpha);
      }

      // Subtle sway for trees & ferns
      let rot = 0;
      if (type === 'tree' || type === 'autumn_tree' || type === 'frost_pine' || type === 'sky_tree') {
        rot = Math.sin(time * 1.45 + seed) * 0.022;
      } else if (type === 'fern' || type === 'sky_blossoms') {
        rot = Math.sin(time * 2.1 + seed) * 0.04;
      }

      if (isImageReady(img)) {
        this._setBlend('normal');
        const coverFlash = prop.coverFlash > 0 ? clamp(prop.coverFlash, 0, 1) : 0;
        this._drawTexRect(this._getImgTex(img, false), x, y, drawW, drawH, spec.anchorY, rot, false, 1, 1, 1, alpha, coverFlash, 0, 0, 1, 1);
      }

      // Soft decorative lantern / crystal / mushroom glow (batched after Y-sort!)
      if (type === 'mushrooms' || type === 'crystal_mushrooms') {
        this._queueGlow(x, y - 16 * s, 46 * s, '#48f5ff', 0.24 * alpha);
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

      this._setBlend('normal');
      this._drawTexRect(tex, x, y - hopY - fLift, finalW, finalH, anchorY, tilt + fTilt, flipX, tintR, tintG, tintB, alpha, o.flash || 0, u0, v0, u1, v1);
    }

    _drawPlayerGL(engine, time) {
      const r = engine.run;
      const pl = r.player;
      const anim = pl.anim;
      const A = engine.assets;
      const atlasImg = A[`${r.fox.asset}_anim`];
      const useAtlas = !!(isImageReady(atlasImg) && atlasImg.naturalWidth >= 512 && anim);
      const baseImg = A[r.fox.asset];
      const turnImg = A[`${r.fox.asset}_turn`];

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

      // Subtle golden aim indicator chevron
      const aimAng = Math.atan2(pl.lastDirY || 0, pl.lastDirX || pl.facing || 1);
      const ax = pl.x + Math.cos(aimAng) * 34;
      const ay = pl.y + 4 + Math.sin(aimAng) * 24;
      this._drawCircleSDF(ax, ay, 4.5, 4.5, 1.0, 0.91, 0.58, 0.65, 0, true);

      // Ultimate levitation ring
      if (r.ult && r.ult.active) {
        const pulse = 1 + 0.08 * Math.sin(time * 10);
        const rgb = getColorRGB(r.fox.palette.accent || '#ffe484');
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
          alpha: ai.alpha * 0.56, shadowAlpha: 0, glowColor: r.fox.palette.accent, glowRadius: 36, time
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

      const invulnBlink = pl.invuln > 0 && Math.floor(time * 22) % 2 === 0;
      const foxGlow = r.fox.id === 'frost' ? '#8ce8ff' : r.fox.id === 'moon' ? '#c8d6ff' : r.fox.id === 'flame' ? '#ff9e42' : '#ffe694';

      this._drawSpriteEntityGL(img, pl.x, pl.y, sz.w, sz.h, {
        srcRect, anchorY, facing: pl.facing, facingScale: faceSc,
        hopY, scaleX: sx, scaleY: sy, tilt,
        flash: pl.hitFlash, alpha: invulnBlink ? 0.65 : 1,
        shadowRadius: 27, shadowAlpha: 0.44,
        glowColor: (r.ult && r.ult.active) ? (r.fox.palette.accent || foxGlow) : (pl.dashTimer > 0 ? r.fox.palette.accent : foxGlow),
        glowRadius: (r.ult && r.ult.active) ? 62 : (pl.dashTimer > 0 ? 50 : 40),
        time
      });
    }

    _drawMoonCloneGL(engine, mc, time) {
      const r = engine.run;
      const img = engine.assets[r.fox.asset];
      const sz = this._fitSize(img, 62);
      const a = clamp(mc.life / Math.min(0.6, mc.maxLife), 0, 1) * 0.78;
      this._drawSpriteEntityGL(img, mc.x, mc.y, sz.w, sz.h, {
        facing: r.player.facing, hopY: 4 + Math.sin(time * 8 + mc.phase) * 3,
        alpha: a, shadowAlpha: 0.22, glowColor: '#b7c9ff', glowRadius: 42, time
      });
    }

    _drawEnemyGL(engine, e, time) {
      const A = engine.assets;
      let img = A[e.def.asset];
      let srcRect = null;
      let anchorY = 0.78;
      let sz;

      const animKey = `${e.def.asset}_anim`;
      const animImg = A[animKey];
      const has4x1 = !!(isImageReady(animImg) && animImg.naturalWidth >= 512);
      const hasBossWing = !!(e.isBoss && (e.id === 'moon_owl' || e.id === 'crystal_dragon'));
      const isWinged = e.id === 'bat' || e.id === 'moth' || e.id === 'crow' || e.id === 'moon_owl' || e.id === 'crystal_dragon' ||
                       e.id === 'meadow_wasp' || e.id === 'autumn_owl' || e.id === 'frost_hawk' || e.id === 'sky_seraph' || e.id === 'astral_phoenix';

      if (has4x1) {
        const fw = animImg.naturalWidth / 4;
        const fh = animImg.naturalHeight;
        let col = Math.floor(e.animPhase * 1.15) & 3;
        if (e.isBoss) {
          col = e.bossAttackFlash > 0 ? 3 : (e.phase >= 2 ? (Math.floor(e.animPhase * 1.6) & 3) : (Math.floor(e.animPhase * 1.1) & 3));
        } else if (e.leapState && e.leapState.airborne) {
          col = 2;
        } else if (e.def.behavior === 'ranged' && e.shootCd !== undefined && e.shootCd < 0.24) {
          col = 3;
        }
        img = animImg;
        srcRect = { sx: col * fw, sy: 0, sw: fw, sh: fh };
        anchorY = 0.90;
        const s = e.isBoss ? Math.round(e.spriteSize * 1.08) : Math.round(e.spriteSize * 1.06);
        sz = { w: s, h: s };
      } else if (hasBossWing) {
        const flapWave = Math.sin(e.animPhase * 1.45);
        const fKey = flapWave > 0.34 ? `${e.def.asset}_up` : flapWave < -0.34 ? `${e.def.asset}_down` : e.def.asset;
        if (isImageReady(A[fKey])) img = A[fKey];
        sz = this._fitSize(img, e.spriteSize);
      } else {
        sz = this._fitSize(img, e.spriteSize);
      }

      let hopY = 0;
      if (e.leapState) hopY = e.leapState.hopY;
      else if (e.def.behavior === 'hop') hopY = Math.abs(Math.sin(e.animPhase)) * (has4x1 ? 7 : 12);
      else if (isWinged) hopY = 12 + Math.sin(e.animPhase) * (has4x1 ? 4.5 : 6);
      else hopY = Math.abs(Math.sin(e.animPhase)) * (has4x1 ? 2.0 : 3.5);

      const tilt = e.def.behavior === 'roll'
        ? e.facing * Math.sin(e.animPhase * 1.4) * (has4x1 ? 0.14 : 0.25)
        : Math.sin(e.animPhase) * (has4x1 ? 0.03 : 0.05);

      if (e.isElite) {
        const pulse = 1 + 0.07 * Math.sin(time * 6.5);
        this._drawCircleSDF(e.x, e.y + 4, e.radius * 1.26 * pulse, e.radius * 0.62 * pulse, 1.0, 0.81, 0.33, 0.92, 0.84, false);
      }

      this._drawSpriteEntityGL(img, e.x, e.y, sz.w, sz.h, {
        srcRect, anchorY, facing: e.facing, hopY, tilt,
        flash: e.hitFlash,
        tintColor: e.freezeTimer > 0 ? '#a8eeff' : e.burnTimer > 0 ? '#ffc49c' : null,
        shadowRadius: e.isBoss ? 50 : Math.max(17, e.radius * 1.12),
        shadowAlpha: 0.42,
        glowColor: e.freezeTimer > 0 ? '#8ce8ff' : e.burnTimer > 0 ? '#ff7b3b' : e.isElite ? '#ffbe42' : (e.isBoss || e.id === 'scarab' || e.id === 'lantern') ? e.def.color : null,
        glowRadius: e.isBoss ? 72 : e.isElite ? 48 : (e.freezeTimer > 0 || e.burnTimer > 0 ? 36 : 32),
        wingFlap: (has4x1 || hasBossWing) ? (isWinged ? 0.22 : 0) : (isWinged ? (e.id === 'bat' ? 1.25 : 0.88) : 0),
        time: time + e.animPhase * 0.2
      });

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

      // 5C. Composite Lightmap (multiply) + Bloom (additive) onto main framebuffer in 2 quads!
      this._bindTarget(null, W, H, 0, 0);
      this._setBlend('multiply');
      // Note: FBO textures are upside-down in GL UV -> flip v0=1, v1=0!
      this._drawTexRect(this.lightTex, W * 0.5, H * 0.5, W, H, 0.5, 0, false, 1, 1, 1, 0.92, 0, 0, 1, 1, 0);

      this._setBlend('additive');
      this._drawTexRect(this.bloomTex, W * 0.5, H * 0.5, W, H, 0.5, 0, false, 1, 1, 1, 1.0, 0, 0, 1, 1, 0);

      // 5D. Volumetric God Rays (sun / moon / crystal shafts)
      if (day.rayAlpha > 0.006 && day.ray) {
        const rayRgb = [day.ray[0] / 255, day.ray[1] / 255, day.ray[2] / 255];
        const rayParallax = -camX * (biome === 'crystal' ? 0.055 : 0.075);
        const diag = Math.hypot(W, H);
        const rayCount = biome === 'frost' ? 3 : 5;
        for (let i = 0; i < rayCount; i++) {
          const baseFrac = biome === 'frost' ? (0.20 + i * 0.30) : (0.24 + i * 0.19);
          const drift = Math.sin(time * (0.26 + i * 0.065) + i * 1.9) * (biome === 'crystal' ? 22 : 38);
          const ox = mod(W * baseFrac + rayParallax + drift, W * 1.2) - W * 0.06;
          const oy = -95;
          const halfRayW = (biome === 'crystal' ? (98 + (i % 3) * 38) : (135 + (i % 3) * 52)) * clamp(W / 1280, 0.65, 1.35);
          const baseAngle = biome === 'crystal' ? 1.76 : biome === 'autumn' ? 2.24 : 2.18;
          const angle = baseAngle + Math.sin(time * 0.20 + i) * 0.022;
          const len = diag * 1.02;
          const breathe = 0.58 + 0.42 * Math.sin(time * (0.52 + i * 0.12) + i * 2.1);
          const rAlpha = clamp(day.rayAlpha * 0.96 * breathe, 0, 0.24);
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

    _renderEdgeIndicatorsGL(r, W, H, camX, camY) {
      const margin = 46;
      const drawInd = (tx, ty, stampKey, color) => {
        const sx = tx - camX + W * 0.5;
        const sy = ty - camY + H * 0.5;
        if (sx >= 24 && sx <= W - 24 && sy >= 24 && sy <= H - 24) return;
        const ang = Math.atan2(sy - H * 0.5, sx - W * 0.5);
        const ix = clamp(W * 0.5 + Math.cos(ang) * (W * 0.5 - margin), margin, W - margin);
        const iy = clamp(H * 0.5 + Math.sin(ang) * (H * 0.5 - margin), margin + 36, H - margin);
        this._setBlend('normal');
        const st = this.stamps[stampKey];
        if (st) this._drawTexRect(st, ix, iy, 40, 40, 0.5, 0, false, 1, 1, 1, 1, 0, 0, 0, 1, 1);
        const rgb = getColorRGB(color);
        this._drawCircleSDF(ix + Math.cos(ang) * 23, iy + Math.sin(ang) * 23, 5, 5, rgb[0], rgb[1], rgb[2], 0.95, 0, false);
      };
      if (r.shrine) drawInd(r.shrine.x, r.shrine.y, 'edge_shrine', '#7aeaff');
      if (r.merchant) drawInd(r.merchant.x, r.merchant.y, 'edge_merchant', '#58f29c');
      if (r.pactAltar) drawInd(r.pactAltar.x, r.pactAltar.y, 'edge_pact', '#c084fc');
      for (let i = 0; i < r.chests.length; i++) drawInd(r.chests[i].x, r.chests[i].y, 'edge_chest', '#ffd966');
      if (r.activeBoss && r.activeBoss.hp > 0) drawInd(r.activeBoss.x, r.activeBoss.y, 'edge_boss', '#ff6b7a');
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

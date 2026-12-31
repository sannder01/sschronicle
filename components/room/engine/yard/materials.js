// Procedural PBR textures (canvas albedo, roughnessMap, bump/normal maps) and custom
// shader patches for atmospheric depth haze, backlit golden rims, two-scale snow normals
// & sparkles, icy road specular & tire treads, footpaths, and natural bark snow accumulation.
import * as THREE from 'three'
import { canvasTex, patch, rng } from './utils.js'

/**
 * Physically motivated height-attenuated directional haze in linear HDR before ACESFilmic.
 * Leaves the near courtyard crisp and high-contrast while distant buildings & CHP stacks
 * recede naturally into layered winter haze.
 */
export function applyAtmosphericFog(mat, U) {
  return patch(mat, 'atmoFog', (sh) => {
    sh.uniforms.uAtmoSunDir = U.uSunDir
    sh.uniforms.uFogSunColor = U.uFogSunColor
    sh.uniforms.uFogSunPower = U.uFogSunPower
    sh.vertexShader =
      'varying vec3 vAtmoW;\n' +
      sh.vertexShader.replace(
        '#include <project_vertex>',
        `#include <project_vertex>
      {
        vec4 awp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
        awp = instanceMatrix * awp;
        #endif
        vAtmoW = (modelMatrix * awp).xyz;
      }`,
      )
    sh.fragmentShader =
      'uniform vec3 uAtmoSunDir, uFogSunColor;\nuniform float uFogSunPower;\nvarying vec3 vAtmoW;\n' +
      sh.fragmentShader
        .replace(
          '#include <opaque_fragment>',
          `#include <opaque_fragment>
          #ifdef USE_FOG
          {
            vec3 atmoV = vAtmoW - cameraPosition;
            float atmoD = length(atmoV);
            vec3 atmoDir = atmoV / max(atmoD, 1e-4);
            // Keep foreground crisp; begin haze gently past 12m so planes separate cleanly
            float effD = max(atmoD - 12.0, 0.0);
            float sunAmt = pow(max(dot(atmoDir, uAtmoSunDir), 1e-4), 4.5);
            float hFade = exp(-max(vAtmoW.y + 7.0, 0.0) * 0.014);
            float fAmt = 1.0 - exp(-effD * effD * fogDensity * fogDensity * mix(0.55, 1.25, hFade));
            vec3 atmoCol = mix(fogColor, uFogSunColor, clamp(sunAmt * uFogSunPower, 0.0, 0.90));
            gl_FragColor.rgb = mix(gl_FragColor.rgb, atmoCol, clamp(fAmt, 0.0, 0.96));
          }
          #endif`,
        )
        .replace('#include <fog_fragment>', '// atmospheric fog applied pre-tonemap')
  })
}

/**
 * Adds a thin warm golden rim edge on backlit silhouettes (buildings, balconies, metal props)
 * so dark against-the-sun facades still read sharply with warm edge highlights.
 */
export function applyBacklitRim(mat, U, strength = 0.28) {
  return patch(mat, `backRim_${strength.toFixed(2)}`, (sh) => {
    sh.uniforms.uRimSunDir = U.uSunDir
    sh.uniforms.uRimSunCol = U.uSunColor
    sh.uniforms.uRimGolden = U.uGolden
    sh.vertexShader =
      'varying vec3 vRimW;\n' +
      sh.vertexShader.replace(
        '#include <project_vertex>',
        `#include <project_vertex>
      {
        vec4 rwp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
        rwp = instanceMatrix * rwp;
        #endif
        vRimW = (modelMatrix * rwp).xyz;
      }`,
      )
    sh.fragmentShader =
      'uniform vec3 uRimSunDir, uRimSunCol;\nuniform float uRimGolden;\nvarying vec3 vRimW;\n' +
      sh.fragmentShader.replace(
        '#include <opaque_fragment>',
        `{
          if (uRimGolden > 0.02) {
            vec3 rV = normalize(cameraPosition - vRimW);
            vec3 rN = normalize(inverseTransformDirection(normal, viewMatrix));
            float fres = pow(max(1.0 - clamp(abs(dot(rN, rV)), 0.0, 1.0), 1e-4), 3.2);
            float sunAlign = pow(max(dot(-rV, uRimSunDir), 1e-4), 1.8) * 0.75 + 0.25;
            float sideCatch = smoothstep(-0.35, 0.35, dot(rN, uRimSunDir));
            outgoingLight += uRimSunCol * fres * sunAlign * sideCatch * uRimGolden * ${strength.toFixed(3)};
          }
        }
        #include <opaque_fragment>`,
      )
  })
}

/**
 * Full terrain surface craft shader:
 * - Two-scale procedural snow normal relief (wind ripples + fine snow grain)
 * - Compacted snow driveway with two tire ruts, chevron tire-tread micro-relief, and
 *   low-roughness ice patches that mirror headlights & sunset sky
 * - Paired human footprint dimples along footpaths
 * - Crisp crystalline snow sparkles on sunlit & headlight-lit facets (shadows stay cold dark blue!)
 */
export function applySnowTerrainCraft(mat, U) {
  return patch(mat, 'snowTerrainCraft', (sh) => {
    sh.uniforms.uSnSunDir = U.uSunDir
    sh.uniforms.uSnSunCol = U.uSunColor
    sh.uniforms.uSnNight = U.uNight
    sh.uniforms.uSnGolden = U.uGolden
    sh.uniforms.uSnHeadPos0 = U.uHeadPos0
    sh.uniforms.uSnHeadDir0 = U.uHeadDir0
    sh.uniforms.uSnHeadInt0 = U.uHeadInt0
    sh.uniforms.uSnHeadPos1 = U.uHeadPos1
    sh.uniforms.uSnHeadDir1 = U.uHeadDir1
    sh.uniforms.uSnHeadInt1 = U.uHeadInt1

    sh.vertexShader =
      'attribute vec4 aSurf;\nvarying vec3 vTerrW;\nvarying vec4 vSurf;\n' +
      sh.vertexShader.replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vSurf = aSurf;
        vTerrW = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
      )

    sh.fragmentShader =
      `uniform vec3 uSnSunDir, uSnSunCol, uSnHeadPos0, uSnHeadDir0, uSnHeadPos1, uSnHeadDir1;
       uniform float uSnNight, uSnGolden, uSnHeadInt0, uSnHeadInt1;
       varying vec3 vTerrW;
       varying vec4 vSurf; // x: road, y: rut, z: path, w: ice

       float tHash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
       float tHash3(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453123); }
       float tNoise2(vec2 p) {
         vec2 i = floor(p), f = fract(p);
         f = f * f * (3.0 - 2.0 * f);
         return mix(mix(tHash2(i), tHash2(i + vec2(1.0, 0.0)), f.x),
                    mix(tHash2(i + vec2(0.0, 1.0)), tHash2(i + vec2(1.0, 1.0)), f.x), f.y);
       }
       float snowDrift(vec2 p) {
         // Smooth broad wind drifts (0.4-2.0m wavelength) soft under grazing sunset light
         float d1 = tNoise2(p * 0.55 + 1.7) * 0.55 + tNoise2(p * 1.18 - 4.3) * 0.30 + tNoise2(p * 2.25 + 8.1) * 0.15;
         return d1;
       }
       float snowRipple(vec2 p) {
         // Very weak fine snow grain / wind ripple
         return tNoise2(p * 6.2 + 3.1) * 0.72 + tNoise2(p * 11.5 - 5.4) * 0.28;
       }
       float lowGoldenSunMask(vec3 wp) {
         // Analytic match to the 4 golden sun stripes in z = -52.5 plane for shadowless low mode
         float xPl = wp.x - 0.30574 * (wp.z + 52.5);
         float s1 = smoothstep(-24.8, -24.1, xPl) * (1.0 - smoothstep(-19.5, -18.8, xPl));
         float s2 = smoothstep(-11.7, -11.0, xPl) * (1.0 - smoothstep(-8.0, -7.3, xPl));
         float s3 = smoothstep(1.5, 2.2, xPl) * (1.0 - smoothstep(5.5, 6.2, xPl));
         float s4 = smoothstep(16.2, 16.9, xPl) * (1.0 - smoothstep(20.5, 21.2, xPl));
         return clamp(max(max(s1, s2), max(s3, s4)), 0.0, 1.0);
       }
       float headIllum(vec3 wp, vec3 hp, vec3 hd, float hi) {
         if (hi < 0.01) return 0.0;
         vec3 d = wp - hp;
         float dist = length(d);
         if (dist > 20.0 || dist < 0.3) return 0.0;
         float c = dot(d / dist, hd);
         return smoothstep(0.86, 0.96, c) * hi / (1.0 + dist * dist * 0.065);
       }
      ` +
      sh.fragmentShader
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
          {
            float camD = length(cameraPosition - vTerrW);
            float detailFade = 1.0 - smoothstep(14.0, 56.0, camD);
            vec2 wp = vTerrW.xz;

            // Smooth 0.4-2m snow drifts (soft normal tilt, never hammered metal!)
            float e1 = 0.20;
            float gx1 = snowDrift(wp + vec2(e1, 0.0)) - snowDrift(wp - vec2(e1, 0.0));
            float gz1 = snowDrift(wp + vec2(0.0, e1)) - snowDrift(wp - vec2(0.0, e1));
            // Very subtle fine ripple
            float e2 = 0.08;
            float gx2 = snowRipple(wp + vec2(e2, 0.0)) - snowRipple(wp - vec2(e2, 0.0));
            float gz2 = snowRipple(wp + vec2(0.0, e2)) - snowRipple(wp - vec2(0.0, e2));

            float softMask = detailFade * (1.0 - vSurf.w * 0.78);
            vec2 grad = (vec2(gx1, gz1) * 0.32 + vec2(gx2, gz2) * 0.095) * softMask;

            // Gentle tire-tread chevrons stamped along the two ruts
            if (vSurf.y > 0.06 && detailFade > 0.05) {
              float rz = -21.6 + 1.5 * sin(wp.x * 0.032);
              float localZ = wp.y - rz;
              float chev = sin(wp.x * 24.0 + abs(fract(localZ * 2.2) - 0.5) * 14.0);
              float ribs = sin(localZ * 36.0);
              float tread = (chev * 0.6 + ribs * 0.4) * vSurf.y * (1.0 - vSurf.w * 0.75) * detailFade;
              grad.x += tread * 0.11;
              grad.y += ribs * vSurf.y * detailFade * 0.055;
              diffuseColor.rgb *= 1.0 - clamp(tread * 0.065, -0.03, 0.08);
            }

            // Soft paired human footprint dimples along footpaths
            if (vSurf.z > 0.10 && detailFade > 0.05) {
              vec2 fp = wp * 1.55;
              vec2 cell = floor(fp);
              vec2 loc = fract(fp) - 0.5;
              float alt = mod(cell.x + cell.y, 2.0) * 2.0 - 1.0;
              vec2 dBoot = (loc - vec2(0.0, alt * 0.14)) * vec2(1.4, 2.4);
              float r2 = dot(dBoot, dBoot);
              float indent = exp(-r2 * 5.5) * vSurf.z * detailFade;
              grad += dBoot * indent * 0.34;
              diffuseColor.rgb *= 1.0 - indent * 0.11;
            }

            // Perturb view-space normal softly
            vec3 wNorm = normalize(inverseTransformDirection(normal, viewMatrix));
            wNorm = normalize(wNorm + vec3(-grad.x, 0.0, -grad.y));
            normal = normalize(transformDirection(wNorm, viewMatrix));

            // Glossy refrozen ice patches on compacted road: reflects headlights & sky gently
            float iceNoise = tNoise2(wp * 0.95 + 4.2) * 0.65 + tNoise2(wp * 3.2 - 2.1) * 0.35;
            float iceMask = clamp(vSurf.w * smoothstep(0.32, 0.68, iceNoise + vSurf.y * 0.32), 0.0, 1.0);
            roughnessFactor = mix(roughnessFactor, 0.90, (1.0 - vSurf.x) * 0.45);
            roughnessFactor = mix(roughnessFactor, 0.16, iceMask);
            diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.78, 0.85, 0.96), iceMask * 0.50);
          }`,
        )
        .replace(
          '#include <aomap_fragment>',
          `#ifndef USE_SHADOWMAP
          if (uSnGolden > 0.02) {
            float sunBand = lowGoldenSunMask(vTerrW);
            float hlKeep = clamp(
              (headIllum(vTerrW, uSnHeadPos0, uSnHeadDir0, uSnHeadInt0)
               + headIllum(vTerrW, uSnHeadPos1, uSnHeadDir1, uSnHeadInt1)) * 1.4,
              0.0, 1.0
            );
            float vis = mix(1.0, max(sunBand, hlKeep), uSnGolden);
            reflectedLight.directDiffuse *= vis;
            reflectedLight.directSpecular *= vis;
          }
          #endif
          #include <aomap_fragment>`,
        )
        .replace(
          '#include <opaque_fragment>',
          `{
            vec3 vDir = normalize(cameraPosition - vTerrW);
            float dist = length(cameraPosition - vTerrW);
            vec3 wN = normalize(inverseTransformDirection(normal, viewMatrix));
            float sunFacing = smoothstep(0.04, 0.22, dot(wN, uSnSunDir));
            float hl = headIllum(vTerrW, uSnHeadPos0, uSnHeadDir0, uSnHeadInt0)
                     + headIllum(vTerrW, uSnHeadPos1, uSnHeadDir1, uSnHeadInt1);

            // Only allow sun sparkles where direct light actually hits (lit bands, not blue shadow!)
            float directLit = smoothstep(0.10, 0.35, dot(reflectedLight.directDiffuse, vec3(0.333)));

            // Rare crisp crystalline snow sparkles on sunlit snow or inside headlight beams
            float cellFade = (1.0 - smoothstep(10.0, 40.0, dist));
            if (cellFade > 0.01 && ((sunFacing > 0.01 && directLit > 0.01) || hl > 0.02)) {
              vec3 cell = floor(vTerrW * 44.0);
              vec3 randN = normalize(vec3(
                tHash3(cell) - 0.5,
                0.42 + tHash3(cell + 17.3) * 0.58,
                tHash3(cell + 43.1) - 0.5
              ));
              float mask = step(0.965, tHash3(cell + 91.7));
              if (sunFacing > 0.01 && directLit > 0.01 && uSnNight < 0.95) {
                vec3 halfV = normalize(uSnSunDir + vDir);
                float glint = pow(max(dot(randN, halfV), 1e-4), 72.0);
                outgoingLight += uSnSunCol * glint * mask * cellFade * sunFacing * directLit * (1.0 - uSnNight) * 0.90;
              }
              if (hl > 0.02) {
                vec3 hDirAvg = normalize(-uSnHeadDir0 + vDir);
                float hGlint = pow(max(dot(randN, hDirAvg), 1e-4), 48.0);
                outgoingLight += vec3(1.0, 0.80, 0.48) * hGlint * mask * cellFade * hl * 0.28;
              }
            }

            // Subtle warm ice-rut reflection streaks from headlights (never clipped white)
            if (vSurf.w > 0.08 && hl > 0.02) {
              vec3 R = reflect(-vDir, wN);
              float spec0 = uSnHeadInt0 > 0.01 ? pow(max(dot(R, -uSnHeadDir0), 1e-4), 32.0) * headIllum(vTerrW, uSnHeadPos0, uSnHeadDir0, uSnHeadInt0) : 0.0;
              float spec1 = uSnHeadInt1 > 0.01 ? pow(max(dot(R, -uSnHeadDir1), 1e-4), 32.0) * headIllum(vTerrW, uSnHeadPos1, uSnHeadDir1, uSnHeadInt1) : 0.0;
              outgoingLight += vec3(1.0, 0.78, 0.45) * (spec0 + spec1) * vSurf.w * 0.30;
            }
          }
          #include <opaque_fragment>`,
        )
  })
}

/**
 * Enhances 3D snow caps (car snow, clods, bench/roof snow, spruce pillows) with rare
 * sunlit crystalline sparkles, shadowless low-mode sunset band support, and optional
 * cool-top + warm-sun-side visibility boost for snow on tree branches & spruce boughs.
 */
export function applySnowCapCraft(mat, U, sparkle = 0.65, isTreeSnow = false) {
  return patch(mat, `snowCapCraft_${sparkle.toFixed(2)}_${isTreeSnow ? 'tr' : 'st'}`, (sh) => {
    sh.uniforms.uCapSunDir = U.uSunDir
    sh.uniforms.uCapSunCol = U.uSunColor
    sh.uniforms.uCapNight = U.uNight
    sh.uniforms.uCapGolden = U.uGolden
    sh.vertexShader =
      'varying vec3 vCapW;\n' +
      sh.vertexShader.replace(
        '#include <project_vertex>',
        `#include <project_vertex>
      {
        vec4 swp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
        swp = instanceMatrix * swp;
        #endif
        vCapW = (modelMatrix * swp).xyz;
      }`,
      )
    sh.fragmentShader =
      `uniform vec3 uCapSunDir, uCapSunCol;
       uniform float uCapNight, uCapGolden;
       varying vec3 vCapW;
       float scHash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453123); }
       float scLowSunMask(vec3 wp) {
         float xPl = wp.x - 0.30574 * (wp.z + 52.5);
         float s1 = smoothstep(-24.8, -24.1, xPl) * (1.0 - smoothstep(-19.5, -18.8, xPl));
         float s2 = smoothstep(-11.7, -11.0, xPl) * (1.0 - smoothstep(-8.0, -7.3, xPl));
         float s3 = smoothstep(1.5, 2.2, xPl) * (1.0 - smoothstep(5.5, 6.2, xPl));
         float s4 = smoothstep(16.2, 16.9, xPl) * (1.0 - smoothstep(20.5, 21.2, xPl));
         return clamp(max(max(s1, s2), max(s3, s4)), 0.0, 1.0);
       }
      ` +
      sh.fragmentShader
        .replace(
          '#include <aomap_fragment>',
          `#ifndef USE_SHADOWMAP
          if (uCapGolden > 0.02) {
            float vis = mix(1.0, scLowSunMask(vCapW), uCapGolden);
            reflectedLight.directDiffuse *= vis;
            reflectedLight.directSpecular *= vis;
          }
          #endif
          #include <aomap_fragment>`,
        )
        .replace(
          '#include <opaque_fragment>',
          `{
            vec3 vDir = normalize(cameraPosition - vCapW);
            vec3 wN = normalize(inverseTransformDirection(normal, viewMatrix));
            ${
              isTreeSnow
                ? `
            // Visible snow strips on spruce boughs & branch crotches at golden hour:
            // bright cool sky-blue strip on top, warm golden glow on the sun-facing edge
            if (uCapGolden > 0.02) {
              float upStrip = smoothstep(0.28, 0.80, wN.y);
              float sunEdge = smoothstep(-0.08, 0.55, dot(wN, uCapSunDir));
              float fres = pow(max(1.0 - clamp(abs(dot(wN, vDir)), 0.0, 1.0), 1e-4), 2.4);
              outgoingLight += vec3(0.18, 0.27, 0.43) * upStrip * uCapGolden;
              outgoingLight += uCapSunCol * sunEdge * (0.35 + 0.65 * fres) * upStrip * uCapGolden * 0.65;
            }
            `
                : ''
            }
            float dist = length(cameraPosition - vCapW);
            float directLit = smoothstep(0.10, 0.35, dot(reflectedLight.directDiffuse, vec3(0.333)));
            float cellFade = (1.0 - smoothstep(8.0, 36.0, dist)) * (1.0 - uCapNight * 0.9) * directLit;
            if (cellFade > 0.01) {
              float sunFacing = smoothstep(0.04, 0.22, dot(wN, uCapSunDir));
              if (sunFacing > 0.01) {
                vec3 cell = floor(vCapW * 44.0);
                vec3 randN = normalize(vec3(
                  scHash(cell) - 0.5,
                  0.40 + scHash(cell + 17.3) * 0.60,
                  scHash(cell + 43.1) - 0.5
                ));
                vec3 halfV = normalize(uCapSunDir + vDir);
                float glint = pow(max(dot(randN, halfV), 1e-4), 68.0);
                float mask = step(0.965, scHash(cell + 91.7));
                outgoingLight += uCapSunCol * glint * mask * cellFade * sunFacing * ${sparkle.toFixed(3)};
              }
            }
          }
          #include <opaque_fragment>`,
        )
  })
}

/**
 * Adds a thin crisp golden rim highlight along the hero car's roof, pillars,
 * and body shoulder facing the low sunset sun.
 */
export function applyCarSunRim(mat, U, strength = 0.95) {
  return patch(mat, `carSunRim_${strength.toFixed(2)}`, (sh) => {
    sh.uniforms.uCrSunDir = U.uSunDir
    sh.uniforms.uCrSunCol = U.uSunColor
    sh.uniforms.uCrGolden = U.uGolden
    sh.vertexShader =
      'varying vec3 vCrW;\n' +
      sh.vertexShader.replace(
        '#include <project_vertex>',
        `#include <project_vertex>
      {
        vec4 crwp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
        crwp = instanceMatrix * crwp;
        #endif
        vCrW = (modelMatrix * crwp).xyz;
      }`,
      )
    sh.fragmentShader =
      'uniform vec3 uCrSunDir, uCrSunCol;\nuniform float uCrGolden;\nvarying vec3 vCrW;\n' +
      sh.fragmentShader.replace(
        '#include <opaque_fragment>',
        `{
          if (uCrGolden > 0.02) {
            vec3 cV = normalize(cameraPosition - vCrW);
            vec3 cN = normalize(inverseTransformDirection(normal, viewMatrix));
            float fres = pow(max(1.0 - clamp(abs(dot(cN, cV)), 0.0, 1.0), 1e-4), 3.4);
            float sunSide = smoothstep(-0.18, 0.52, dot(cN, uCrSunDir));
            float upperShoulder = smoothstep(0.08, 0.72, cN.y);
            outgoingLight += uCrSunCol * fres * sunSide * (0.30 + 0.70 * upperShoulder) * uCrGolden * ${strength.toFixed(3)};
          }
        }
        #include <opaque_fragment>`,
      )
  })
}

/**
 * Natural winter tree bark shader:
 * - Thin patchy snow on UPPER branch faces only (by world normal Y with 2-scale noise gaps)
 * - Leeward snow streaks clinging to vertical trunks (along wind direction)
 * - Warm backlit golden rim outline along twigs & bark silhouette against the low sun
 */
export function applyTreeBarkCraft(mat, U, { isTwigs = false, snowAmount = 1.0 } = {}) {
  const key = `treeBark_${isTwigs ? 'tw' : 'mj'}_${snowAmount.toFixed(2)}`
  return patch(mat, key, (sh) => {
    sh.uniforms.uBkSunDir = U.uSunDir
    sh.uniforms.uBkSunCol = U.uSunColor
    sh.uniforms.uBkGolden = U.uGolden
    sh.uniforms.uBkNight = U.uNight

    sh.vertexShader =
      'varying vec3 vBarkW;\nvarying vec3 vBarkL;\n' +
      sh.vertexShader.replace(
        '#include <project_vertex>',
        `#include <project_vertex>
      {
        vBarkL = position;
        vec4 bwp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
        bwp = instanceMatrix * bwp;
        #endif
        vBarkW = (modelMatrix * bwp).xyz;
      }`,
      )

    sh.fragmentShader =
      `uniform vec3 uBkSunDir, uBkSunCol;
       uniform float uBkGolden, uBkNight;
       varying vec3 vBarkW, vBarkL;
       float bkH(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
       float bkN(vec3 p) {
         vec3 i = floor(p), f = fract(p);
         f = f * f * (3.0 - 2.0 * f);
         return mix(
           mix(mix(bkH(i), bkH(i + vec3(1.0, 0.0, 0.0)), f.x),
               mix(bkH(i + vec3(0.0, 1.0, 0.0)), bkH(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
           mix(mix(bkH(i + vec3(0.0, 0.0, 1.0)), bkH(i + vec3(1.0, 0.0, 1.0)), f.x),
               mix(bkH(i + vec3(0.0, 1.0, 1.0)), bkH(i + vec3(1.0, 1.0, 1.0)), f.x), f.y),
           f.z
         );
       }
      ` +
      sh.fragmentShader
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
          float bkTopSnow = 0.0;
          {
            vec3 wn = normalize(inverseTransformDirection(normal, viewMatrix));
            float nMacro = bkN(vBarkW * 2.1);
            float nFine = bkN(vBarkW * 8.6 + 3.7);
            float patchy = nMacro * 0.65 + nFine * 0.35;

            // 1. Crisp irregular snow strip on upper branch surfaces with natural gaps
            float topMask = smoothstep(${isTwigs ? '0.48' : '0.38'}, ${isTwigs ? '0.84' : '0.74'}, wn.y + (patchy - 0.50) * 0.48);
            topMask *= smoothstep(0.28, 0.58, patchy) * ${snowAmount.toFixed(2)};
            bkTopSnow = topMask;

            // 2. Leeward side snow clinging to vertical tree trunks (+wind dir ~ (0.97, 0.23))
            float trunkZone = (1.0 - smoothstep(0.30, 0.65, abs(wn.y))) * (1.0 - smoothstep(2.2, 6.2, vBarkL.y));
            float leeSide = smoothstep(0.38, 0.82, dot(wn.xz / max(length(wn.xz), 1e-4), vec2(0.97, 0.23)));
            float streakN = bkN(vec3(vBarkW.x * 3.5, vBarkW.y * 1.1, vBarkW.z * 3.5));
            float leeMask = trunkZone * leeSide * smoothstep(0.42, 0.72, streakN) * ${(isTwigs ? 0.0 : 0.78).toFixed(2)};

            float s = clamp(max(topMask, leeMask), 0.0, 0.94);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.90, 0.94, 1.0), s);
            roughnessFactor = mix(roughnessFactor, 0.86, s);
          }`,
        )
        .replace(
          '#include <opaque_fragment>',
          `{
            // Golden-hour branch snow readability: bright cool sky strip on top + warm sun-side edge
            if (uBkGolden > 0.02) {
              vec3 vD = normalize(cameraPosition - vBarkW);
              vec3 wN = normalize(inverseTransformDirection(normal, viewMatrix));
              float fres = pow(max(1.0 - clamp(abs(dot(wN, vD)), 0.0, 1.0), 1e-4), ${isTwigs ? '1.8' : '2.6'});
              float backAmt = pow(max(dot(-vD, uBkSunDir), 1e-4), 2.2);
              float sunRim = smoothstep(-0.35, 0.42, dot(wN, uBkSunDir));
              outgoingLight += uBkSunCol * fres * (0.16 + 0.84 * backAmt) * sunRim * uBkGolden * ${(isTwigs ? 0.62 : 0.4).toFixed(2)};
              if (bkTopSnow > 0.01) {
                float upMask = smoothstep(0.35, 0.82, wN.y);
                float sunSide = smoothstep(-0.08, 0.55, dot(wN, uBkSunDir));
                outgoingLight += vec3(0.22, 0.32, 0.50) * upMask * bkTopSnow * uBkGolden * 0.78;
                outgoingLight += uBkSunCol * sunSide * (0.40 + 0.60 * fres) * bkTopSnow * uBkGolden * 0.76;
              }
            }
          }
          #include <opaque_fragment>`,
        )
  })
}

/** Adds bright crystalline glint to shattered glass shards resting on snow or tumbling in air. */
export function applyShardGlint(mat, U) {
  return patch(mat, 'shardGlint', (sh) => {
    sh.uniforms.uShSunDir = U.uSunDir
    sh.uniforms.uShSunCol = U.uSunColor
    sh.uniforms.uShHeadPos1 = U.uHeadPos1
    sh.uniforms.uShHeadInt1 = U.uHeadInt1
    sh.vertexShader =
      'varying vec3 vShW;\n' +
      sh.vertexShader.replace(
        '#include <project_vertex>',
        `#include <project_vertex>
      {
        vec4 swp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
        swp = instanceMatrix * swp;
        #endif
        vShW = (modelMatrix * swp).xyz;
      }`,
      )
    sh.fragmentShader =
      'uniform vec3 uShSunDir, uShSunCol, uShHeadPos1;\nuniform float uShHeadInt1;\nvarying vec3 vShW;\n' +
      sh.fragmentShader.replace(
        '#include <opaque_fragment>',
        `{
          vec3 vD = normalize(cameraPosition - vShW);
          vec3 wN = normalize(inverseTransformDirection(normal, viewMatrix));
          // Sharp specular flashes from both sun and remaining working headlight
          vec3 hSun = normalize(uShSunDir + vD);
          float gSun = pow(max(abs(dot(wN, hSun)), 1e-4), 36.0);
          vec3 toHead = normalize(uShHeadPos1 - vShW);
          vec3 hCar = normalize(toHead + vD);
          float gCar = pow(max(abs(dot(wN, hCar)), 1e-4), 24.0) * uShHeadInt1;
          float fres = pow(max(1.0 - clamp(abs(dot(wN, vD)), 0.0, 1.0), 1e-4), 2.2);
          outgoingLight += uShSunCol * gSun * 2.2 + vec3(1.0, 0.88, 0.65) * gCar * 1.9 + vec3(0.7, 0.82, 0.96) * fres * 0.45;
        }
        #include <opaque_fragment>`,
      )
  })
}

/** Builds all shared procedural textures and PBR materials for the courtyard. */
export function createMaterials(U, tracker, quality = 'high') {
  const aniso = quality === 'high' ? 8 : 2
  const texOpts = (srgb, repeat) => ({ srgb, repeat, aniso, tracker })

  // 1. Concrete panels (lighter beige-grey slabs + crisp dark seams + meltwater weathering)
  const concreteMap = canvasTex(
    512,
    512,
    (ctx, w, h) => {
      const r = rng(11)
      ctx.fillStyle = '#c4c1bc'
      ctx.fillRect(0, 0, w, h)
      const pw = w / 4,
        ph = h / 4
      for (let gy = 0; gy < 4; gy++) {
        for (let gx = 0; gx < 4; gx++) {
          const v = 186 + Math.floor((r() - 0.5) * 22)
          const warm = Math.floor((r() - 0.4) * 14)
          ctx.fillStyle = `rgb(${v + warm},${v + Math.floor(warm * 0.55)},${v - Math.floor(warm * 0.45)})`
          ctx.fillRect(gx * pw + 3, gy * ph + 3, pw - 6, ph - 6)
        }
      }
      // Fine concrete aggregate
      for (let i = 0; i < 8500; i++) {
        const shade = 140 + Math.floor(r() * 82)
        ctx.fillStyle = `rgba(${shade},${shade},${shade},0.14)`
        ctx.fillRect(r() * w, r() * h, 1 + r() * 2.2, 1 + r() * 2.2)
      }
      // Crisp recessed panel seams (readable both in sunlit day and backlit silhouette)
      ctx.strokeStyle = 'rgba(38,40,46,0.82)'
      ctx.lineWidth = 4
      for (let i = 0; i <= 4; i++) {
        ctx.beginPath()
        ctx.moveTo(i * pw, 0)
        ctx.lineTo(i * pw, h)
        ctx.stroke()
        ctx.beginPath()
        ctx.moveTo(0, i * ph)
        ctx.lineTo(w, i * ph)
        ctx.stroke()
      }
      // Thin bright chamfer line right beside each seam so seams catch oblique sunset light
      ctx.strokeStyle = 'rgba(235,232,226,0.28)'
      ctx.lineWidth = 1.5
      for (let i = 0; i < 4; i++) {
        ctx.beginPath()
        ctx.moveTo(i * pw + 3, 0)
        ctx.lineTo(i * pw + 3, h)
        ctx.stroke()
        ctx.beginPath()
        ctx.moveTo(0, i * ph + 3)
        ctx.lineTo(w, i * ph + 3)
        ctx.stroke()
      }
      // Meltwater streaks below horizontal panel seams
      for (let i = 0; i < 95; i++) {
        const x = r() * w
        const y = Math.floor(r() * 4) * ph
        const len = 14 + r() * 64
        const gr = ctx.createLinearGradient(x, y, x, y + len)
        gr.addColorStop(0, 'rgba(54,54,58,0.26)')
        gr.addColorStop(1, 'rgba(54,54,58,0)')
        ctx.fillStyle = gr
        ctx.fillRect(x, y, 1.5 + r() * 3.5, len)
      }
    },
    texOpts(true, [1, 1]),
  )

  const concreteRough = canvasTex(
    256,
    256,
    (ctx, w, h) => {
      const r = rng(12)
      ctx.fillStyle = '#cfcfcf'
      ctx.fillRect(0, 0, w, h)
      for (let i = 0; i < 4000; i++) {
        const v = 165 + Math.floor(r() * 80)
        ctx.fillStyle = `rgb(${v},${v},${v})`
        ctx.fillRect(r() * w, r() * h, 2 + r() * 4, 2 + r() * 4)
      }
      ctx.strokeStyle = '#f2f2f2'
      ctx.lineWidth = 2
      for (let i = 0; i <= 4; i++) {
        const p = i * (w / 4)
        ctx.beginPath()
        ctx.moveTo(p, 0)
        ctx.lineTo(p, h)
        ctx.stroke()
        ctx.beginPath()
        ctx.moveTo(0, p)
        ctx.lineTo(w, p)
        ctx.stroke()
      }
    },
    texOpts(false, [1, 1]),
  )

  // 2. Clean weathered red-brown brick (world-scaled UVs on transformer booth, no black glitches)
  const brickMap = canvasTex(
    512,
    512,
    (ctx, w, h) => {
      const r = rng(21)
      ctx.fillStyle = '#8d8882' // mortar
      ctx.fillRect(0, 0, w, h)
      const rows = 16,
        cols = 8
      const bh = h / rows,
        bw = w / cols
      for (let row = 0; row < rows; row++) {
        const off = (row % 2) * (bw * 0.5)
        for (let col = -1; col <= cols; col++) {
          const rr = 136 + Math.floor((r() - 0.5) * 34)
          const gg = 76 + Math.floor((r() - 0.5) * 20)
          const bb = 58 + Math.floor((r() - 0.5) * 16)
          ctx.fillStyle = `rgb(${rr},${gg},${bb})`
          ctx.fillRect(col * bw + off + 2.5, row * bh + 2.5, bw - 5, bh - 5)
          // Subtle light mineral efflorescence
          if (r() > 0.76) {
            ctx.fillStyle = 'rgba(218,220,225,0.18)'
            ctx.fillRect(col * bw + off + 4, row * bh + 3.5, bw - 8, bh * 0.42)
          }
        }
      }
      // Fine grain
      for (let i = 0; i < 4500; i++) {
        const v = 90 + Math.floor(r() * 80)
        ctx.fillStyle = `rgba(${v},${(v * 0.8) | 0},${(v * 0.7) | 0},0.10)`
        ctx.fillRect(r() * w, r() * h, 2, 2)
      }
    },
    texOpts(true, [1, 1]),
  )

  const brickBump = canvasTex(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#404040' // recessed mortar
      ctx.fillRect(0, 0, w, h)
      const rows = 16,
        cols = 8,
        bh = h / rows,
        bw = w / cols
      ctx.fillStyle = '#d4d4d4'
      for (let row = 0; row < rows; row++) {
        const off = (row % 2) * (bw * 0.5)
        for (let col = -1; col <= cols; col++) {
          ctx.fillRect(col * bw + off + 1.5, row * bh + 1.5, bw - 3, bh - 3)
        }
      }
    },
    texOpts(false, [1, 1]),
  )

  const brickRough = canvasTex(
    256,
    256,
    (ctx, w, h) => {
      const r = rng(22)
      ctx.fillStyle = '#e5e5e5'
      ctx.fillRect(0, 0, w, h)
      const rows = 16,
        cols = 8,
        bh = h / rows,
        bw = w / cols
      for (let row = 0; row < rows; row++) {
        const off = (row % 2) * (bw * 0.5)
        for (let col = -1; col <= cols; col++) {
          const v = 185 + Math.floor(r() * 45)
          ctx.fillStyle = `rgb(${v},${v},${v})`
          ctx.fillRect(col * bw + off + 1, row * bh + 1, bw - 2, bh - 2)
        }
      }
    },
    texOpts(false, [1, 1]),
  )

  // 3. Snow micro-texture (wind-rippled roughness + bump)
  const snowBump = canvasTex(
    512,
    512,
    (ctx, w, h) => {
      const r = rng(31)
      ctx.fillStyle = '#808080'
      ctx.fillRect(0, 0, w, h)
      for (let i = 0; i < 180; i++) {
        const x = r() * w,
          y = r() * h
        const rw = 24 + r() * 72,
          rh = 6 + r() * 14
        const v = 96 + Math.floor(r() * 74)
        const gr = ctx.createRadialGradient(x, y, 1, x, y, rw * 0.5)
        gr.addColorStop(0, `rgba(${v},${v},${v},0.34)`)
        gr.addColorStop(1, 'rgba(128,128,128,0)')
        ctx.save()
        ctx.translate(x, y)
        ctx.scale(1, rh / rw)
        ctx.fillStyle = gr
        ctx.beginPath()
        ctx.arc(0, 0, rw * 0.5, 0, Math.PI * 2)
        ctx.fill()
        ctx.restore()
      }
      for (let i = 0; i < 14000; i++) {
        const v = 84 + Math.floor(r() * 120)
        ctx.fillStyle = `rgba(${v},${v},${v},0.30)`
        ctx.fillRect(r() * w, r() * h, 1.5, 1.5)
      }
    },
    texOpts(false, [14, 14]),
  )

  const snowRough = canvasTex(
    256,
    256,
    (ctx, w, h) => {
      const r = rng(32)
      ctx.fillStyle = '#d4d4d4'
      ctx.fillRect(0, 0, w, h)
      for (let i = 0; i < 7000; i++) {
        const v = 165 + Math.floor(r() * 85)
        ctx.fillStyle = `rgb(${v},${v},${v})`
        ctx.fillRect(r() * w, r() * h, 2, 2)
      }
    },
    texOpts(false, [16, 16]),
  )

  // 4. Weathered wood planks for benches
  const woodMap = canvasTex(
    512,
    256,
    (ctx, w, h) => {
      const r = rng(41)
      ctx.fillStyle = '#654935'
      ctx.fillRect(0, 0, w, h)
      for (let y = 0; y < h; y += 2) {
        const v = Math.sin(y * 0.14 + r() * 0.4) * 14 + (r() - 0.5) * 16
        ctx.fillStyle = `rgb(${(100 + v) | 0},${(73 + v * 0.7) | 0},${(53 + v * 0.5) | 0})`
        ctx.fillRect(0, y, w, 2)
      }
      for (let i = 0; i < 360; i++) {
        ctx.fillStyle = r() > 0.5 ? 'rgba(42,26,18,0.22)' : 'rgba(150,118,92,0.16)'
        ctx.fillRect(r() * w, r() * h, 40 + r() * 180, 1 + r() * 1.5)
      }
    },
    texOpts(true, [1, 1]),
  )

  const woodRough = canvasTex(
    256,
    128,
    (ctx, w, h) => {
      const r = rng(42)
      ctx.fillStyle = '#c6c6c6'
      ctx.fillRect(0, 0, w, h)
      for (let i = 0; i < 240; i++) {
        const v = 155 + Math.floor(r() * 85)
        ctx.fillStyle = `rgb(${v},${v},${v})`
        ctx.fillRect(r() * w, r() * h, 30 + r() * 120, 2)
      }
    },
    texOpts(false, [1, 1]),
  )

  // 5. Brushed / weathered painted metal roughness map
  const metalRough = canvasTex(
    256,
    256,
    (ctx, w, h) => {
      const r = rng(51)
      ctx.fillStyle = '#808080'
      ctx.fillRect(0, 0, w, h)
      for (let i = 0; i < 2600; i++) {
        const v = 70 + Math.floor(r() * 135)
        ctx.fillStyle = `rgba(${v},${v},${v},0.35)`
        ctx.fillRect(r() * w, r() * h, 4 + r() * 18, 2 + r() * 6)
      }
    },
    texOpts(false, [2, 2]),
  )

  // 6. Birch trunk bark (white papery bark with dark lenticels + fissured dark base)
  const birchMap = canvasTex(
    256,
    512,
    (ctx, w, h) => {
      const r = rng(61)
      ctx.fillStyle = '#dbd6cc'
      ctx.fillRect(0, 0, w, h)
      for (let i = 0; i < 95; i++) {
        const y = r() * h
        ctx.fillStyle = `rgba(165,155,142,${0.14 + r() * 0.16})`
        ctx.fillRect(0, y, w, 2 + r() * 7)
      }
      for (let i = 0; i < 340; i++) {
        const x = r() * w,
          y = r() * h
        ctx.fillStyle = `rgba(42,36,32,${0.48 + r() * 0.45})`
        ctx.fillRect(x, y, 8 + r() * 34, 1.2 + r() * 2.4)
      }
      const gr = ctx.createLinearGradient(0, h * 0.72, 0, h)
      gr.addColorStop(0, 'rgba(54,46,40,0)')
      gr.addColorStop(0.55, 'rgba(56,48,42,0.75)')
      gr.addColorStop(1, 'rgba(46,40,35,0.94)')
      ctx.fillStyle = gr
      ctx.fillRect(0, h * 0.7, w, h * 0.3)
    },
    texOpts(true, [1, 1]),
  )

  const barkRough = canvasTex(
    256,
    256,
    (ctx, w, h) => {
      const r = rng(62)
      ctx.fillStyle = '#dcdcdc'
      ctx.fillRect(0, 0, w, h)
      for (let i = 0; i < 2000; i++) {
        const v = 160 + Math.floor(r() * 90)
        ctx.fillStyle = `rgb(${v},${v},${v})`
        ctx.fillRect(r() * w, r() * h, 2 + r() * 3, 8 + r() * 24)
      }
    },
    texOpts(false, [1, 2]),
  )

  // 7. Elm / Maple / Birch-twig bark: rich dark grey-brown furrowed bark (NOT black!)
  const elmMap = canvasTex(
    256,
    512,
    (ctx, w, h) => {
      const r = rng(63)
      ctx.fillStyle = '#5a4f46'
      ctx.fillRect(0, 0, w, h)
      for (let i = 0; i < 1600; i++) {
        const base = 58 + Math.floor(r() * 54)
        ctx.fillStyle = `rgba(${base + 10},${base + 2},${base - 6},0.55)`
        ctx.fillRect(r() * w, r() * h, 2 + r() * 4.5, 14 + r() * 52)
      }
      // Deep warm-brown bark furrows
      for (let i = 0; i < 420; i++) {
        ctx.fillStyle = 'rgba(38,31,26,0.48)'
        ctx.fillRect(r() * w, r() * h, 1.5 + r() * 2.5, 22 + r() * 68)
      }
      // Light lichen/frost specks in crevices
      for (let i = 0; i < 260; i++) {
        ctx.fillStyle = 'rgba(190,196,204,0.14)'
        ctx.fillRect(r() * w, r() * h, 2, 10 + r() * 24)
      }
    },
    texOpts(true, [1, 2]),
  )

  // 8. CHP smokestack red-and-white industrial warning stripes
  const stackMap = canvasTex(
    256,
    512,
    (ctx, w, h) => {
      const r = rng(71)
      const bands = 10
      const bh = h / bands
      for (let i = 0; i < bands; i++) {
        const isRed = i < 6 && i % 2 === 0
        ctx.fillStyle = isRed ? '#a23528' : '#cbc8c0'
        ctx.fillRect(0, i * bh, w, bh + 1)
      }
      const soot = ctx.createLinearGradient(0, 0, 0, h * 0.25)
      soot.addColorStop(0, 'rgba(26,24,25,0.68)')
      soot.addColorStop(1, 'rgba(26,24,25,0)')
      ctx.fillStyle = soot
      ctx.fillRect(0, 0, w, h * 0.25)
      for (let i = 0; i < 2200; i++) {
        const v = 50 + Math.floor(r() * 140)
        ctx.fillStyle = `rgba(${v},${v},${v},0.12)`
        ctx.fillRect(r() * w, r() * h, 2, 4 + r() * 14)
      }
    },
    texOpts(true, [1, 1]),
  )

  // 9. Car frosted glass with wiper-cleared arcs
  const frostMap = canvasTex(
    512,
    256,
    (ctx, w, h) => {
      const r = rng(81)
      ctx.fillStyle = '#9bb2c8'
      ctx.fillRect(0, 0, w, h)
      const gr = ctx.createRadialGradient(w * 0.5, h * 0.62, w * 0.12, w * 0.5, h * 0.5, w * 0.58)
      gr.addColorStop(0, 'rgba(14,22,34,0.95)')
      gr.addColorStop(0.64, 'rgba(24,36,52,0.72)')
      gr.addColorStop(0.86, 'rgba(186,208,228,0.42)')
      gr.addColorStop(1, 'rgba(224,236,248,0.84)')
      ctx.fillStyle = gr
      ctx.fillRect(0, 0, w, h)
      ctx.fillStyle = 'rgba(12,20,30,0.90)'
      for (const cx of [w * 0.34, w * 0.68]) {
        ctx.beginPath()
        ctx.moveTo(cx, h)
        ctx.arc(cx, h * 0.98, h * 0.78, Math.PI * 1.12, Math.PI * 1.88)
        ctx.closePath()
        ctx.fill()
      }
      for (let i = 0; i < 4200; i++) {
        const x = r() * w,
          y = r() * h
        const edge = Math.max(Math.abs(x / w - 0.5) * 2, Math.abs(y / h - 0.55) * 2)
        if (edge > 0.56) {
          ctx.fillStyle = `rgba(235,244,255,${(edge - 0.54) * 0.52 * r()})`
          ctx.fillRect(x, y, 2 + r() * 3, 2 + r() * 3)
        }
      }
    },
    texOpts(true, [1, 1]),
  )

  const frostRough = canvasTex(
    512,
    256,
    (ctx, w, h) => {
      const r = rng(82)
      ctx.fillStyle = '#c4c4c4'
      ctx.fillRect(0, 0, w, h)
      ctx.fillStyle = '#121212'
      for (const cx of [w * 0.34, w * 0.68]) {
        ctx.beginPath()
        ctx.moveTo(cx, h)
        ctx.arc(cx, h * 0.98, h * 0.78, Math.PI * 1.12, Math.PI * 1.88)
        ctx.closePath()
        ctx.fill()
      }
      for (let i = 0; i < 2800; i++) {
        const x = r() * w,
          y = r() * h
        const edge = Math.max(Math.abs(x / w - 0.5) * 2, Math.abs(y / h - 0.55) * 2)
        if (edge > 0.58) {
          const v = 160 + Math.floor(r() * 88)
          ctx.fillStyle = `rgb(${v},${v},${v})`
          ctx.fillRect(x, y, 2, 2)
        }
      }
    },
    texOpts(false, [1, 1]),
  )

  // 10. Ribbed glass headlight lens bump texture
  const lensBump = canvasTex(
    256,
    128,
    (ctx, w, h) => {
      ctx.fillStyle = '#808080'
      ctx.fillRect(0, 0, w, h)
      for (let x = 0; x < w; x++) {
        const flute = Math.sin((x / w) * Math.PI * 36) * 75 + 128
        ctx.fillStyle = `rgb(${flute | 0},${flute | 0},${flute | 0})`
        ctx.fillRect(x, 0, 1, h)
      }
      ctx.fillStyle = 'rgba(200,200,200,0.35)'
      for (let y = h * 0.35; y < h * 0.65; y += 6) {
        ctx.fillRect(0, y, w, 2)
      }
    },
    texOpts(false, [1, 1]),
  )

  // 11. Soft radial glow sprite texture (headlight halos, lamp halos)
  const haloTex = canvasTex(
    256,
    256,
    (ctx, w, h) => {
      const gr = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2)
      gr.addColorStop(0.0, 'rgba(255,255,255,1.0)')
      gr.addColorStop(0.08, 'rgba(255,250,240,0.85)')
      gr.addColorStop(0.22, 'rgba(255,235,200,0.32)')
      gr.addColorStop(0.48, 'rgba(255,210,150,0.08)')
      gr.addColorStop(0.75, 'rgba(255,190,120,0.018)')
      gr.addColorStop(1.0, 'rgba(255,180,100,0.0)')
      ctx.fillStyle = gr
      ctx.fillRect(0, 0, w, h)
    },
    texOpts(true, null),
  )

  // 12. Soft wispy noise puff sprite texture (exhaust steam, roof/basement vents, snow puffs)
  const puffTex = canvasTex(
    256,
    256,
    (ctx, w, h) => {
      const r = rng(91)
      ctx.clearRect(0, 0, w, h)
      for (let i = 0; i < 32; i++) {
        const a = r() * Math.PI * 2
        const d = r() * w * 0.24
        const cx = w * 0.5 + Math.cos(a) * d
        const cy = h * 0.5 + Math.sin(a) * d
        const rad = w * (0.16 + r() * 0.22)
        const gr = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad)
        gr.addColorStop(0, 'rgba(255,255,255,0.22)')
        gr.addColorStop(0.55, 'rgba(240,246,255,0.10)')
        gr.addColorStop(1, 'rgba(240,246,255,0)')
        ctx.fillStyle = gr
        ctx.beginPath()
        ctx.arc(cx, cy, rad, 0, Math.PI * 2)
        ctx.fill()
      }
    },
    texOpts(true, null),
  )

  // 13. Car metallic flake roughness
  const carPaintRough = canvasTex(
    256,
    256,
    (ctx, w, h) => {
      const r = rng(94)
      ctx.fillStyle = '#424242'
      ctx.fillRect(0, 0, w, h)
      for (let i = 0; i < 5000; i++) {
        const v = 46 + Math.floor(r() * 40)
        ctx.fillStyle = `rgb(${v},${v},${v})`
        ctx.fillRect(r() * w, r() * h, 1.5, 1.5)
      }
    },
    texOpts(false, [4, 4]),
  )

  // ---- Build shared PBR materials ----
  const mk = (m) => {
    applyAtmosphericFog(m, U)
    return tracker.mat(m)
  }

  const snowTerrain = mk(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.9,
      metalness: 0.0,
      roughnessMap: snowRough,
      bumpMap: snowBump,
      bumpScale: 0.004,
      envMapIntensity: 0.6,
    }),
  )
  applySnowTerrainCraft(snowTerrain, U)

  const snowCap = mk(
    new THREE.MeshStandardMaterial({
      color: 0xf4f7fc,
      roughness: 0.89,
      metalness: 0.0,
      roughnessMap: snowRough,
      bumpMap: snowBump,
      bumpScale: 0.005,
      envMapIntensity: 0.6,
    }),
  )
  applySnowCapCraft(snowCap, U, 0.65, false)

  const treeSnowCap = mk(
    new THREE.MeshStandardMaterial({
      color: 0xf4f8ff,
      roughness: 0.88,
      metalness: 0.0,
      roughnessMap: snowRough,
      bumpMap: snowBump,
      bumpScale: 0.005,
      envMapIntensity: 0.65,
    }),
  )
  applySnowCapCraft(treeSnowCap, U, 0.55, true)

  const concrete = mk(
    new THREE.MeshStandardMaterial({
      color: 0xe6e2dc,
      vertexColors: true,
      map: concreteMap,
      roughnessMap: concreteRough,
      bumpMap: concreteMap,
      bumpScale: 0.055,
      roughness: 0.9,
      metalness: 0.02,
    }),
  )
  applyBacklitRim(concrete, U, 0.34)

  const curbConcrete = mk(
    new THREE.MeshStandardMaterial({
      color: 0xbac0c8,
      vertexColors: true,
      map: concreteMap,
      roughnessMap: concreteRough,
      bumpMap: concreteMap,
      bumpScale: 0.03,
      roughness: 0.92,
      metalness: 0.02,
    }),
  )

  const darkConcrete = mk(
    new THREE.MeshStandardMaterial({
      color: 0x5c616a,
      vertexColors: true,
      roughnessMap: concreteRough,
      roughness: 0.92,
      metalness: 0.04,
    }),
  )
  applyBacklitRim(darkConcrete, U, 0.22)

  const brick = mk(
    new THREE.MeshStandardMaterial({
      color: 0xdfd4ce,
      map: brickMap,
      roughnessMap: brickRough,
      bumpMap: brickBump,
      bumpScale: 0.032,
      roughness: 0.94,
      metalness: 0.0,
    }),
  )
  applyBacklitRim(brick, U, 0.24)

  const wood = mk(
    new THREE.MeshStandardMaterial({
      color: 0xd0beae,
      map: woodMap,
      roughnessMap: woodRough,
      bumpMap: woodMap,
      bumpScale: 0.025,
      roughness: 0.88,
      metalness: 0.0,
    }),
  )

  const paintedMetal = mk(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughnessMap: metalRough,
      roughness: 0.48,
      metalness: 0.62,
    }),
  )
  applyBacklitRim(paintedMetal, U, 0.3)

  const darkIron = mk(
    new THREE.MeshStandardMaterial({
      color: 0x323842,
      roughnessMap: metalRough,
      roughness: 0.54,
      metalness: 0.76,
    }),
  )
  applyBacklitRim(darkIron, U, 0.32)

  // Tree barks: birch trunk (white papery), birch fine twigs (dark brown-grey), elm/maple (dark grey-brown)
  const birchBark = mk(
    new THREE.MeshStandardMaterial({
      color: 0xece8e0,
      map: birchMap,
      roughnessMap: barkRough,
      bumpMap: birchMap,
      bumpScale: 0.035,
      roughness: 0.88,
      metalness: 0.0,
    }),
  )
  applyTreeBarkCraft(birchBark, U, { isTwigs: false, snowAmount: 0.95 })

  const birchTwigBark = mk(
    new THREE.MeshStandardMaterial({
      color: 0x7d6d62,
      map: elmMap,
      roughnessMap: barkRough,
      roughness: 0.9,
      metalness: 0.0,
    }),
  )
  applyTreeBarkCraft(birchTwigBark, U, { isTwigs: true, snowAmount: 0.78 })

  const elmBark = mk(
    new THREE.MeshStandardMaterial({
      color: 0x9b8e82,
      map: elmMap,
      roughnessMap: barkRough,
      bumpMap: elmMap,
      bumpScale: 0.045,
      roughness: 0.92,
      metalness: 0.0,
    }),
  )
  applyTreeBarkCraft(elmBark, U, { isTwigs: false, snowAmount: 1.0 })

  const elmTwigBark = mk(
    new THREE.MeshStandardMaterial({
      color: 0x8a7d72,
      map: elmMap,
      roughnessMap: barkRough,
      roughness: 0.92,
      metalness: 0.0,
    }),
  )
  applyTreeBarkCraft(elmTwigBark, U, { isTwigs: true, snowAmount: 0.82 })

  const spruceNeedle = mk(
    new THREE.MeshStandardMaterial({
      color: 0x2a4030,
      vertexColors: true,
      roughnessMap: barkRough,
      roughness: 0.92,
      metalness: 0.0,
    }),
  )
  applyBacklitRim(spruceNeedle, U, 0.25)

  const stackMat = mk(
    new THREE.MeshStandardMaterial({
      color: 0xe6e2dc,
      map: stackMap,
      roughnessMap: concreteRough,
      roughness: 0.9,
      metalness: 0.05,
    }),
  )

  // Hero & parked car materials (1.2-1.6 envMapIntensity + thin golden sun-side roof/shoulder rim)
  const carPaint = mk(
    new THREE.MeshPhysicalMaterial({
      color: 0x2a4563,
      roughness: 0.24,
      metalness: 0.62,
      roughnessMap: carPaintRough,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      envMapIntensity: 1.45,
    }),
  )
  applyCarSunRim(carPaint, U, 0.95)

  const parkedCarPaint = mk(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.32,
      metalness: 0.52,
      roughnessMap: carPaintRough,
      clearcoat: 0.78,
      clearcoatRoughness: 0.16,
      envMapIntensity: 1.35,
    }),
  )

  const chrome = mk(
    new THREE.MeshStandardMaterial({
      color: 0xedf2f8,
      roughness: 0.1,
      metalness: 0.96,
      envMapIntensity: 1.6,
    }),
  )

  const reflectorChrome = mk(
    new THREE.MeshStandardMaterial({
      color: 0xf4f8ff,
      roughness: 0.08,
      metalness: 0.98,
      flatShading: true, // crisp multi-faceted automotive headlight reflector
      envMapIntensity: 1.8,
    }),
  )

  const rubber = mk(
    new THREE.MeshStandardMaterial({
      color: 0x1c1f24,
      roughnessMap: metalRough,
      roughness: 0.86,
      metalness: 0.06,
    }),
  )

  const carGlass = mk(
    new THREE.MeshPhysicalMaterial({
      color: 0x90a8c2,
      map: frostMap,
      roughnessMap: frostRough,
      roughness: 0.38,
      metalness: 0.14,
      clearcoat: 0.9,
      clearcoatRoughness: 0.1,
      envMapIntensity: 1.5,
    }),
  )
  applyCarSunRim(carGlass, U, 0.45)

  const lensGlass = mk(
    new THREE.MeshPhysicalMaterial({
      color: 0xfff6e8,
      roughness: 0.1,
      metalness: 0.06,
      bumpMap: lensBump,
      bumpScale: 0.016,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
      envMapIntensity: 1.6,
    }),
  )

  const shardGlass = mk(
    new THREE.MeshPhysicalMaterial({
      color: 0xeef5ff,
      roughness: 0.05,
      metalness: 0.16,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      envMapIntensity: 2.2,
    }),
  )
  applyShardGlint(shardGlass, U)

  const plateMat = mk(
    new THREE.MeshStandardMaterial({
      color: 0xdce0e5,
      roughnessMap: metalRough,
      roughness: 0.42,
      metalness: 0.35,
    }),
  )

  return {
    textures: {
      concreteMap,
      concreteRough,
      brickMap,
      brickBump,
      brickRough,
      snowBump,
      snowRough,
      woodMap,
      woodRough,
      metalRough,
      birchMap,
      elmMap,
      barkRough,
      stackMap,
      frostMap,
      frostRough,
      lensBump,
      haloTex,
      puffTex,
      carPaintRough,
    },
    snowTerrain,
    snowCap,
    treeSnowCap,
    concrete,
    curbConcrete,
    darkConcrete,
    brick,
    wood,
    paintedMetal,
    darkIron,
    birchBark,
    birchTwigBark,
    elmBark,
    elmTwigBark,
    spruceNeedle,
    stackMat,
    carPaint,
    parkedCarPaint,
    chrome,
    reflectorChrome,
    rubber,
    carGlass,
    lensGlass,
    shardGlass,
    plateMat,
  }
}

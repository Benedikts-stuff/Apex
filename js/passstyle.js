/**
 * @fileoverview The Schwarzhornpass rebuilt in the golden-hour style of the
 * look demo (lookdev.html).
 *
 * One ground for everything: the terrain mesh, the grass, the trees and the
 * rocks all read the same 2 m grid, so nothing floats or sinks. The road,
 * walls and rails come straight from the track data the physics uses.
 */
(function() {
'use strict';
const AX = window.AX;
const THREE = window.THREE;
const {clamp, lerp, smoothstep} = AX;
const {GeoBuilder, roundedBox, M} = AX.Models;
const W = AX.worldTex;
const C = (h) => new THREE.Color(h).convertSRGBToLinear();
const v3 = (c) =>
    'vec3(' + [c.r, c.g, c.b].map((x) => x.toFixed(4)).join(',') + ')';
const v3a = (a) => 'vec3(' + a.map((x) => x.toFixed(4)).join(',') + ')';

// ---------------------------------------------- palette (as in the demo)
const SUN = new THREE.Vector3(-0.62, 0.22, -0.75).normalize();
// Sky and haze colours are written the way they should look on screen. The
// picture goes through the renderer's filmic curve, so toScene() runs that
// curve backwards: it returns the scene colour that comes out as the given
// screen colour. Sky, haze and the far ridges all use it, which is why the
// horizon and the mist on the mountains meet in one tone.
const EXPOSURE = 1.15;
const toScene = (hex) => {
  const t = new THREE.Color(hex).convertSRGBToLinear();
  // Inverse of ACESFilmicToneMapping (three r128): output matrix, the fitted
  // curve, input matrix, exposure / 0.6.
  const y = [
    1.60475,
    -0.53108,
    -0.07367,
    -0.10208,
    1.10813,
    -0.00605,
    -0.00327,
    -0.07276,
    1.07602,
  ];
  const inv3 = (m, v) => {
    const [a, b, c, d, e, f, g, h, i] = m;
    const A = e * i - f * h;
    const B = -(d * i - f * g);
    const Cc = d * h - e * g;
    const det = a * A + b * B + c * Cc;
    return [
      (A * v[0] - (b * i - c * h) * v[1] + (b * f - c * e) * v[2]) / det,
      (B * v[0] + (a * i - c * g) * v[1] - (a * f - c * d) * v[2]) / det,
      (Cc * v[0] - (a * h - b * g) * v[1] + (a * e - b * d) * v[2]) / det,
    ];
  };
  const q = inv3(y, [t.r, t.g, t.b]).map((v) => {
    const A = v * 0.983729 - 1;
    const B = v * 0.4329510 - 0.0245786;
    const Cq = v * 0.238081 + 0.000090537;
    return Math.max(
        0, (-B - Math.sqrt(Math.max(0, B * B - 4 * A * Cq))) / (2 * A));
  });
  const r = inv3(
                [
                  0.59719,
                  0.35458,
                  0.04823,
                  0.07600,
                  0.90834,
                  0.01566,
                  0.02840,
                  0.13383,
                  0.83777,
                ],
                q)
                .map((v) => Math.max(0, v) * 0.6 / EXPOSURE);
  return new THREE.Color(r[0], r[1], r[2]);
};
// Three skies over the same pass (setting "sky"). Each brings its own light,
// haze and ridge colours, so everything stays in one mood.
// - flag: the fog's near distance tells the shared haze code which sky is up
//   (see below).
// - wet: the ground and road are wet (only after the rain; the materials then
//   darken, see WET).
// - sat: the picture's saturation in the final pass.
// - cloud: the cloud banks. w, h: their size; edge: where their shade turns
//   to sunlit (higher: only the sun's side lit); haze: how deep they stand in
//   the haze, [high in the sky, added toward the horizon].
const SKIES = {
  // Deep violet dusk, golden light from low in the west: the look the pass
  // was drawn in.
  violet: {
    flag: 44.5,
    wet: 0,
    sat: 1.0,
    cloud: {w: 1, h: 1, edge: [-0.15, 0.55], haze: [0.3, 0.35]},
    sun: C('#ffd2a2'),
    sunI: 3.2,
    hemiSky: C('#c9caf2'),
    hemiGround: C('#a88a62'),
    hemiI: 1.0,
    top: toScene('#4a5cae'),
    topSun: toScene('#7b6cb8'),
    grad: 0.55,
    hazeWarm: toScene('#f0bf9c'),
    hazeCool: toScene('#b3a3c8'),
    fogFar: 460,
    sunDisc: new THREE.Color(9.0, 5.6, 2.9),
    cloudLit: toScene('#ffc7a0'),
    cloudShade: toScene('#8573ad'),
    ring: [toScene('#56607c'), toScene('#7c769e'), toScene('#a596bd')],
  },
  // Late afternoon: clear blue above, pale peach haze, lighter and airier.
  blue: {
    flag: 44.6,
    wet: 0,
    sat: 1.0,
    cloud: {w: 1, h: 1, edge: [-0.15, 0.55], haze: [0.3, 0.35]},
    sun: C('#ffe1bc'),
    sunI: 3.2,
    hemiSky: C('#c2d2f6'),
    hemiGround: C('#a8946e'),
    hemiI: 1.05,
    top: toScene('#4f8fe0'),
    topSun: toScene('#86aee6'),
    grad: 0.4,
    hazeWarm: toScene('#ecd6bf'),
    hazeCool: toScene('#c2cde6'),
    fogFar: 620,
    sunDisc: new THREE.Color(10.0, 8.2, 5.6),
    cloudLit: toScene('#fff3e0'),
    cloudShade: toScene('#9fb0d6'),
    ring: [toScene('#5d7189'), toScene('#8597b4'), toScene('#aebcd6')],
  },
  // Just after a shower: the air washed clear (a long view, little haze), the
  // sun low and bright under the heavy clouds moving off (their sunlit edges
  // warm, their bellies dark slate), colours a little richer, the ground wet.
  rain: {
    flag: 44.7,
    wet: 1,
    sat: 1.06,
    cloud: {w: 1.5, h: 0.7, edge: [0.05, 0.75], haze: [0.1, 0.42]},
    sun: C('#ffd8a6'),
    sunI: 3.6,
    hemiSky: C('#b9c9ea'),
    hemiGround: C('#8e7c5c'),
    hemiI: 1.0,
    top: toScene('#3d79cc'),
    topSun: toScene('#a9c6e4'),
    grad: 0.45,
    hazeWarm: toScene('#f5dab2'),
    hazeCool: toScene('#b3c6da'),
    fogFar: 800,
    sunDisc: new THREE.Color(12.0, 9.0, 5.4),
    cloudLit: toScene('#ffe1b4'),
    cloudShade: toScene('#465064'),
    ring: [toScene('#4a6075'), toScene('#6b7f9b'), toScene('#97a8c3')],
  },
};
const skyOf = (id) => SKIES[id] || SKIES.violet;
const P = {
  sun: SKIES.violet.sun,
  sunI: SKIES.violet.sunI,
  hemiSky: SKIES.violet.hemiSky,
  hemiGround: SKIES.violet.hemiGround,
  hemiI: SKIES.violet.hemiI,
  gravel: C('#b5a78f'),
  gravelDark: C('#988a73'),
  dirt: C('#a07a54'),
  dirtDark: C('#7d5c40'),
  dirtMoist: C('#4f3826'),
  dirtCrumb: C('#b8946a'),
  kerbRed: C('#b3302a'),
  kerbWhite: C('#e9e4da'),
  bale: C('#d8b66a'),
  baleDark: C('#b39150'),
  gDeep: C('#3d6a2c'),
  gWarm: C('#93a33a'),
  gDry: C('#c9a64e'),
  earth: C('#7a6450'),
  forestFloor: C('#34502a'),
  road: C('#6c6b6a'),
  roadLine: C('#f2eee6'),
  shoulder: C('#8d8a85'),
  rock: C('#716b69'),
  rockLight: C('#867f7a'),
  snow: C('#eceaee'),
  stoneA: C('#8a8279'),
  stoneB: C('#a1978a'),
  cap: C('#b9b0a2'),
  rail: C('#7b8087'),
  water: C('#4f8fa0'),
  pine: [C('#2f4f3c'), C('#35563f'), C('#2a4738'), C('#3c5c44')],
  trunk: C('#4a3426'),
  gold: ['#f2b232', '#f7c94a', '#e98f2a', '#ffd86a', '#d9761f'].map(C),
  maple: ['#ff8a2a', '#ff6d1f', '#ffa640', '#f25a1c', '#ffbf55'].map(C),
  flowers: ['#fffaf0', '#fff6e0', '#fff1a8', '#ffd84d', '#f6b0cf'].map(C),
  ring: [C('#4e6a50'), C('#7e7f9c'), C('#a9a3c4')],
};
const SUNV = v3a(SUN.toArray());

// ---------------------------------------------- noise shared by JS and GLSL
const nA = (x, z) => Math.sin(x + Math.sin(z * 0.73) * 1.7) *
    Math.cos(z * 0.87 - Math.sin(x * 0.55) * 1.3);
const GLSL_NOISE =
    'float nA(vec2 p){ return sin(p.x + sin(p.y * 0.73) * 1.7) * cos(p.y * 0.87 - sin(p.x * 0.55) * 1.3); }';
const patchJS = (x, z) => nA(x * 0.021, z * 0.021) * 0.65 +
    nA(x * 0.057 + 3.1, z * 0.057 - 1.7) * 0.35;
const dryJS = (x, z) => nA(x * 0.043 - 7.0, z * 0.043 + 2.0);
// groundCol() of GLSL_GROUND in JS, with the very numbers the shader is given
// (v3 rounds them to 4 places): the grass takes its meadow colour from here,
// once per tuft, instead of working it out in the shader.
const r4 = (c) => [+c.r.toFixed(4), +c.g.toFixed(4), +c.b.toFixed(4)];
// Q: a look's palette (LOOKS below); default P, the one every track had.
const groundColJS = (x, z, out, Q) => {
  const q = Q || P;
  const D = r4(q.gDeep);
  const W = r4(q.gWarm);
  const Y = r4(q.gDry);
  const a = smoothstep(-0.55, 0.75, patchJS(x, z));
  const b = smoothstep(0.45, 0.95, dryJS(x, z)) * 0.55;
  for (let k = 0; k < 3; k++) {
    const c = D[k] + (W[k] - D[k]) * a;
    out[k] = c + (Y[k] - c) * b;
  }
  return out;
};
const forestJS = (x, z) =>
    nA(x * 0.016 + 11, z * 0.016 - 4) * 0.7 + nA(x * 0.05, z * 0.05) * 0.3;
const groundGLSL = (Q) => `${GLSL_NOISE}
    vec3 groundCol(vec2 w){
      float pt = nA(w * 0.021) * 0.65 + nA(w * 0.057 + vec2(3.1, -1.7)) * 0.35;
      float dr = nA(w * 0.043 + vec2(-7.0, 2.0));
      vec3 c = mix(${v3(Q.gDeep)}, ${v3(Q.gWarm)}, smoothstep(-0.55, 0.75, pt));
      c = mix(c, ${v3(Q.gDry)}, smoothstep(0.45, 0.95, dr) * 0.55);
      return c;
    }
    float forestM(vec2 w){ return nA(w * 0.016 + vec2(11.0, -4.0)) * 0.7 + nA(w * 0.05) * 0.3; }`;
// A look's terrain takes groundGLSL of its own palette (terrainMat).
const GLSL_GROUND = groundGLSL(P);
// Wet (after the rain): grass, stone and earth a shade darker and a little
// richer, as when they have just been rained on. [saturation round the
// colour's own brightness, brightness] on linear colours; earth darkens most,
// as wet soil does. Only a wet world's materials carry it (in their shader
// text and cache key): the dry skies run exactly the shaders they ran before.
const WET = {
  grass: [1.12, 0.72],
  stone: [1.2, 0.72],
  earth: [1.15, 0.84],
};
const wetJS = (c, w) => {
  const l = c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722;
  const f = (x) => Math.max(0, l + (x - l) * w[0]) * w[1];
  return new THREE.Color(f(c.r), f(c.g), f(c.b));
};
const GLSL_WET =
    'vec3 wetC(vec3 c, vec2 w){ float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); return max(mix(vec3(l), c, w.x), 0.0) * w.y; }';
const wetV = (w) => 'vec2(' + w.map((x) => x.toFixed(3)).join(',') + ')';

// The fogged point's place in the world (vFogWP): a varying the haze below
// reads, declared once into three.js' fog chunks.
{
  const C = THREE.ShaderChunk;
  C.fog_pars_vertex =
      C.fog_pars_vertex + '\n#ifdef USE_FOG\n\tvarying vec3 vFogWP;\n#endif';
  C.fog_vertex = C.fog_vertex +
      '\n#ifdef USE_FOG\n\tvFogWP = cameraPosition + (vec4(mvPosition.xyz, 0.0) * viewMatrix).xyz;\n#endif';
  C.fog_pars_fragment =
      C.fog_pars_fragment + '\n#ifdef USE_FOG\n\tvarying vec3 vFogWP;\n#endif';
}
// ------------ haze: golden toward the sun, lavender away from it
// Switched on by the style's fog (near = 44.5, 44.6 or 44.7: the sky's flag);
// every other world keeps its own fog. HAZE_ON: the style's fog is up;
// HAZE_F: how much haze (hzF); HAZE_CAP: at most this much. The coast's sea
// reads the same (seaMat).
const HAZE_ON = 'fogNear > 44.4 && fogNear < 44.8';
const HAZE_CAP = '0.86';
const HAZE_F = `float hzF = 1.0 - exp(-max(fogDepth - 44.5, 0.0) / fogFar);
        hzF *= 1.0 - 0.5 * smoothstep(70.0, 400.0, vFogWP.y);`;
{
  const ch = THREE.ShaderChunk;
  const orig = ch.fog_fragment;
  const A = SKIES.violet;
  const B = SKIES.blue;
  const R = SKIES.rain;
  // One smooth curve by distance and height: mist lies in the valley and
  // thins toward the ridges; never a hard switch. The far slopes keep a
  // little of their own light and shade (cap below 1), so the mountains read
  // as layers. The sky's colours: violet, then blue over it, then the rain's
  // over that (each pick a mix by 0 or 1, so violet and blue come out exactly
  // as they did with only the two).
  ch.fog_fragment = `#ifdef USE_FOG
      if (${HAZE_ON}) {
        float hzV = step(44.55, fogNear), hzR = step(44.65, fogNear);
        vec3 hzD = normalize(vFogWP - cameraPosition);
        float hzS = clamp(dot(hzD, ${SUNV}) * 0.5 + 0.5, 0.0, 1.0);
        vec3 hzC = mix(mix(mix(${v3(A.hazeCool)}, ${v3(B.hazeCool)}, hzV), ${
      v3(R.hazeCool)}, hzR), mix(mix(${v3(A.hazeWarm)}, ${
      v3(B.hazeWarm)}, hzV), ${v3(R.hazeWarm)}, hzR), pow(hzS, 1.7));
        ${HAZE_F}
        gl_FragColor.rgb = mix(gl_FragColor.rgb, hzC, clamp(hzF, 0.0, ${
      HAZE_CAP}));
      } else {
    #endif
    ${orig}
    #ifdef USE_FOG
      }
    #endif`;
}
AX.windT = AX.windT || {value: 0};
// ---------------------------------------------- shadows that stand still
// Two shadow maps, both of the same sun:
// - far: the whole modelled valley in one map, drawn once when the world is
//   built. It never moves, so a shadow out there never shifts, appears or
//   changes, however you ride.
// - near: a sharper map round the camera for the detail close by. It moves in
//   whole texels of its own grid (see placeNear), so every shadow edge stays
//   exactly where it was drawn.
// Between the two lies a wide, soft cross-fade. Both show the same trees and
// walls, so nothing pops; the edge only gets finer. Switched on wherever a
// scene has exactly two shadow-casting directional lights (only the styled
// pass does).
{
  const ch = THREE.ShaderChunk;
  const line =
      'directLight.color *= all( bvec2( directLight.visible, receiveShadow ) ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;';
  if (ch.lights_fragment_begin.indexOf(line) < 0) {
    console.warn('passstyle: shadow line not found, shadows stay single-map');
  }
  ch.lights_fragment_begin =
      ch.lights_fragment_begin.replace(line, `#if NUM_DIR_LIGHT_SHADOWS == 2
			#if UNROLLED_LOOP_INDEX == 0
			if ( directLight.visible && receiveShadow ) {
				vec3 psC = vDirectionalShadowCoord[ 0 ].xyz / vDirectionalShadowCoord[ 0 ].w;
				float psE = max( abs( psC.x - 0.5 ), abs( psC.y - 0.5 ) ) * 2.0;
				float psW = ( psC.z < 0.0 || psC.z > 1.0 ) ? 1.0 : smoothstep( 0.55, 0.95, psE );
				float psN = 1.0, psF = 1.0;
				if ( psW < 1.0 ) psN = getShadow( directionalShadowMap[ 0 ], directionalLightShadows[ 0 ].shadowMapSize, directionalLightShadows[ 0 ].shadowBias, directionalLightShadows[ 0 ].shadowRadius, vDirectionalShadowCoord[ 0 ] );
				if ( psW > 0.0 ) psF = getShadow( directionalShadowMap[ 1 ], directionalLightShadows[ 1 ].shadowMapSize, directionalLightShadows[ 1 ].shadowBias, directionalLightShadows[ 1 ].shadowRadius, vDirectionalShadowCoord[ 1 ] );
				directLight.color *= mix( psN, psF, psW );
			}
			#endif
		#else
		${line}
		#endif`);
  // The second sun is there only to carry the far map (its light is 0, and
  // sun 0 above already reads its shadow). Lit like any other light it would
  // cost a whole BRDF in every pixel that adds exactly nothing: left out.
  const lit =
      '\t\t#endif\n\t\t#endif\n\t\tRE_Direct( directLight, geometry, material, reflectedLight );';
  if (ch.lights_fragment_begin.split(lit).length !== 2) {
    console.warn(
        'passstyle: directional light loop not found, the far sun stays lit');
  } else {
    ch.lights_fragment_begin =
        ch.lights_fragment_begin.replace(lit, `\t\t#endif\n\t\t#endif
		#if NUM_DIR_LIGHT_SHADOWS == 2 && UNROLLED_LOOP_INDEX == 1
		#else
		RE_Direct( directLight, geometry, material, reflectedLight );
		#endif`);
  }
}

// Matt surfaces (meadow, grass, rock): no mirror glare. Looking into the low
// sun, the standard material would lay a pale sheen over everything that
// faces up; grass and ground keep their colour instead.
const MATTE = (fs) => fs.replace(
    '#include <lights_fragment_end>',
    '#include <lights_fragment_end>\nreflectedLight.directSpecular = vec3(0.0); reflectedLight.indirectSpecular = vec3(0.0);');
// ---------------------------------------------------------------- materials
// real === true, the corridor's ground: the rock cuts (type-3 edges) where
// the hillside is too gentle for the rock face to show (it shows only above
// about 40 degrees, realDressing) are rock in the ground itself: grey
// limestone and scree in the rock palette, the face's own tone. aRock (0..1,
// realDressing writes it) marks the cut, from the barrier line to a metre
// past its top; there the ground turns to rock where it is steeper than about
// 20-27 degrees (ROCK_BAND, on 1 - normal.y), its edge into the grass soft
// and a little ragged. See terrainMat for the other values of real.
const ROCK_BAND = {
  lo: 0.06,
  hi: 0.11,
};
// The grass and the flowers keep off the ground from this rock weight (rb0
// in the shader): the shader's edge noise (+-0.28) lifts patches of scree up
// from about 0.2, so no tuft may stand on rock-coloured ground from there,
// not only in the core.
const ROCK_NOGRASS = 0.2;
// The stone's grain, shared by the cut's ground (CUT_ROCK) and the rock face
// (realDressing's face material) so the two read as one stone, at world
// point w (vec3) with fw (how much ground one pixel covers [m]).
// - STONE_NQ: the place, taken with the height too (on xz alone the noise
//   would be drawn out into streaks down a steep slope).
// - STONE_TONE (0..1): its tone in big patches.
// - STONE_GRAIN: the scree's stones lighter and darker, finer up close (a
//   factor, as the ground has always had it).
// - STONE_GRAIN_FACE: the same noises on the face, centred on 1 and at about
//   half the contrast (the face keeps its colour).
const STONE_NQ = (w) => `${w}.xz + ${w}.y * vec2(0.6, 0.8)`;
const STONE_TONE = 'smoothstep(0.25, 0.8, nA(nq * 0.21))';
const STONE_GRAIN =
    '(0.86 + 0.24 * mix(0.5, nA(nq * 2.3), 1.0 - smoothstep(0.1, 0.3, fw)) + 0.08 * (mix(0.5, nA(nq * 7.0), 1.0 - smoothstep(0.028, 0.07, fw)) - 0.5))';
const STONE_GRAIN_FACE =
    '(1.0 + 0.13 * nA(nq * 2.3) * (1.0 - smoothstep(0.1, 0.3, fw)) + 0.05 * nA(nq * 7.0) * (1.0 - smoothstep(0.028, 0.07, fw)))';
const CUT_ROCK = `{
            float rb0 = vRock * smoothstep(${ROCK_BAND.lo.toFixed(3)}, ${
    ROCK_BAND.hi.toFixed(3)}, 1.0 - vWN.y);
            // its edge breaks up into patches of scree and grass, and round it the grass thins to bare earth
            vec2 nq = ${STONE_NQ('vW')}; float fw = fw2;
            float rb = smoothstep(0.32, 0.68, rb0 + ((nA(nq * 0.37 + vec2(3.0, 11.0)) - 0.5) * 0.3 + (nA(nq * 1.1 + vec2(-7.0, 2.0)) - 0.5) * 0.25) * step(0.001, rb0));
            g = mix(g, ${v3(P.earth)} * 0.95, smoothstep(0.0, 0.45, rb0) * 0.4);
            if (rb > 0.0) {
              vec3 rc = mix(${v3(P.rock)}, ${v3(P.rockLight)}, ${STONE_TONE});
              // the bedding: a faint darker seam every 1.3 m of height (the face's ledges), wavering a little
              float bed = smoothstep(0.84, 0.97, fract((vW.y + (nA(nq * 0.12) - 0.5) * 0.7) / 1.3));
              rc *= 1.0 - 0.16 * bed * (1.0 - smoothstep(0.15, 0.6, fw2));
              // scree: loose stones lighter and darker, finer up close
              rc *= ${STONE_GRAIN};
              g = mix(g, rc * 0.88, rb);
            }
          }`;
// SURF_COL: the surf at the foot of a look's sea cliffs.
const CANOPY = C('#2e4a39');
const CANOPY_AUT = C('#9a6a30');
const SURF_COL = C('#e6e9e4');
// The real roads' mountains by their REAL altitude (m above sea, the track's
// height scale taken out: js/realworld.js RW.alt):
// - above the tree line (blending in from tree[0] to tree[1]) grey rock
//   comes through the high grass in patches (some alpine grass stays);
// - from snow[0] to snow[1] the first early-autumn snow lies on them, only
//   where the ground is gentle enough to hold it (normal y from ny[0], none,
//   to ny[1], full): steep faces stay rock.
// Both lines wobble by up to about +-55 m (two slow noises on the place
// alone, so they never flicker). The 20 m ring's shader (real === 'ring',
// ALPINE_RING and ALPINE_SNOW) and the coarser rings' vertex colours
// (alpineJS) use the same numbers. The snow's own colour (P.snow) is a
// slightly cool white: the low golden sun warms it where it falls, the sky's
// lavender cools it in the shade.
const ALPINE = {
  tree: [1650, 1850],
  snow: [2000, 2200],
  ny: [0.55, 0.8],
  rock: [0.85, 0.15],
  keep: [0.6, 0.35],
  grey: 0.5,
};
// Snow and bare rock shine through the haze the way real snowfields do
// through alpine haze: on the real roads' far ground the haze's share is cut
// by keep (ALPINE.keep: [snow, rock above the tree line], weighted by how
// much of each lies there). The low golden sun turns the grey rock as tan as
// the dry grass, so the rock above the tree line also loses part of the
// sun's warmth (ALPINE.grey: how much of its lit colour goes to its grey).
// Only the far materials of a real road take this (hazeKeep: their own copy
// of the haze chunk, the shared one is untouched).
const HAZE_MIX =
    'gl_FragColor.rgb = mix(gl_FragColor.rgb, hzC, clamp(hzF, 0.0, 0.86));';
const hazeKeep = (k, gr) => {
  const f = THREE.ShaderChunk.fog_fragment;
  const grey =
      `gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722))), ${
          gr});      // (Task 7b: the rock greyer)\n`;
  if (f.split(HAZE_MIX).length !== 2) {
    console.warn('passstyle: haze mix not found, the snow keeps the full haze');
    return grey + f;
  }
  return grey +
      f.replace(
          HAZE_MIX,
          `gl_FragColor.rgb = mix(gl_FragColor.rgb, hzC, clamp(hzF, 0.0, 0.86) * (1.0 - ${
              k}));      // (Task 7b: snow and rock hold out)`);
};
const ALPINE_ALT = (w) => `nA(${w} * 0.0021 + vec2(1.7, -3.1)) * 40.0 + nA(${
    w} * 0.0093 + vec2(-4.2, 0.6)) * 15.0`;
const ALPINE_RING = `float altR = uAlt.x + vW.y * uAlt.y + ${
    ALPINE_ALT('vW.xz')};      // (the real altitude, its lines wobbling)
          float tln = smoothstep(${ALPINE.tree[0].toFixed(1)}, ${
    ALPINE.tree[1].toFixed(1)}, altR) * (${ALPINE.rock[0].toFixed(2)} + ${
    ALPINE.rock[1].toFixed(
        2)} * smoothstep(-0.3, 0.6, nA(vW.xz * 0.006 + vec2(2.3, 8.1)))) * (1.0 - 0.5 * fo);
          g = mix(g, mix(${v3(P.rock)}, ${
    v3(P.rockLight)}, 0.5 + 0.5 * rk), tln);      // above the tree line: grey rock in patches`;
const ALPINE_SNOW = `float snw = smoothstep(${ALPINE.snow[0].toFixed(1)}, ${
    ALPINE.snow[1].toFixed(1)}, altR) * smoothstep(${
    ALPINE.ny[0].toFixed(2)}, ${ALPINE.ny[1].toFixed(2)}, vWN.y);
          g = mix(g, ${
    v3(P.snow)}, snw);      // the snow (after the wet: fresh, not darkened)
          float psKeep = ${ALPINE.keep[0].toFixed(2)} * snw + ${
    ALPINE.keep[1].toFixed(
        2)} * tln * (1.0 - snw);      // (how much of the haze they hold off: hazeKeep)
          float psGrey = ${ALPINE.grey.toFixed(2)} * tln * (1.0 - snw);`;
// The same on a far ring's vertex colour (rk: 0..1, its rock tone).
const alpineJS = (x, z, alt, ny, fo, rk, out) => {
  const a = alt + nA(x * 0.0021 + 1.7, z * 0.0021 - 3.1) * 40 +
      nA(x * 0.0093 - 4.2, z * 0.0093 + 0.6) * 15;
  const tl = smoothstep(ALPINE.tree[0], ALPINE.tree[1], a) *
      (ALPINE.rock[0] +
       ALPINE.rock[1] *
           smoothstep(-0.3, 0.6, nA(x * 0.006 + 2.3, z * 0.006 + 8.1))) *
      (1 - 0.5 * fo);
  const sn = smoothstep(ALPINE.snow[0], ALPINE.snow[1], a) *
      smoothstep(ALPINE.ny[0], ALPINE.ny[1], ny);
  const RK = r4(P.rock);
  const RL = r4(P.rockLight);
  const SN = r4(P.snow);
  for (let k = 0; k < 3; k++) {
    const c = out[k] + (RK[k] + (RL[k] - RK[k]) * rk - out[k]) * tl;
    out[k] = c + (SN[k] - c) * sn;
  }
  // aKeep: the haze held off, the rock's grey (hazeKeep).
  out[3] = ALPINE.keep[0] * sn + ALPINE.keep[1] * tl * (1 - sn);
  out[4] = ALPINE.grey * tl * (1 - sn);
};
const forestNoise = (Q) => `g = mix(g, ${
    v3(Q.forestFloor)}, smoothstep(0.22, 0.5, forestM(vW.xz)) * smoothstep(8.0, 16.0, vRoad) * 0.55);
          g = mix(g, ${
    v3(Q.gDry)} * 0.95, smoothstep(230.0, 360.0, vW.y + vAltN) * 0.55);`;
const FOREST_NOISE = forestNoise(P);
const FOREST_COVER = (ring) => `float fo = smoothstep(0.15, 0.85, vFor);
          g = mix(g, ${
    v3(P.forestFloor)}, fo * smoothstep(8.0, 16.0, vRoad) * 0.55);
          g = mix(g, ${
    v3(P.gDry)} * 0.95, smoothstep(230.0, 360.0, vW.y + vAltN) * 0.55 * (1.0 - fo));
          vec3 cnp = mix(${v3(CANOPY)}, ${
    v3(CANOPY_AUT)}, smoothstep(0.3, 0.9, nA(vW.xz * 0.013 + vec2(5.0, -2.0))) * 0.55);
          g = mix(g, cnp, fo * ${
    ring ? '0.9' :
           'smoothstep(80.0, 320.0, distance(vW, cameraPosition)) * 0.85'});`;
// A look with bands (the canyon): its rock in horizontal layers by world
// height, 7.5 m to a set: a deep red, an orange red and a pale buff band, the
// lines wavering a little over the land (a metre or two) and finely
// striated. bandJS below is the same in JS (the landmarks' vertex colours).
const BAND = {
  per: 7.5,
  a: [0.4, 0.46],
  p: [0.74, 0.79, 0.93, 0.98],
};
const bandGLSL = (Q) => `
    vec3 bandC(vec3 w, float rk){
      float by = w.y + nA(w.xz * 0.011) * 2.2 + nA(w.xz * 0.05 + vec2(3.0, 1.0)) * 0.5;
      float f = fract(by / ${BAND.per.toFixed(1)});
      vec3 c = mix(${v3(Q.band1)}, ${v3(Q.band2)}, smoothstep(${
    BAND.a[0].toFixed(2)}, ${BAND.a[1].toFixed(2)}, f));
      c = mix(c, ${v3(Q.bandPale)}, smoothstep(${BAND.p[0].toFixed(2)}, ${
    BAND.p[1].toFixed(2)}, f) * (1.0 - smoothstep(${BAND.p[2].toFixed(2)}, ${
    BAND.p[3].toFixed(2)}, f)));
      return c * (0.93 + 0.04 * sin(by * 2.6) + 0.06 * rk);
    }`;
/**
 * The terrain's material: meadow, forest floor, rock, gravel traps, earth by
 * the road, the wet ground and the cloud shadows, all worked out in its
 * shader.
 *
 * real: a real road's ground (js/realworld.js), whose meshes carry aFor, the
 * forest share from the land cover. There the forest floor follows the cover
 * instead of the noise, and from a hundred metres or so off, where the
 * ground between the trunks no longer shows, the forest takes its canopy's
 * colour (dark spruce and fir green flecked with the beeches' copper); the
 * dry high grass stays out of it. real === true: the corridor's ground, with
 * the rock cuts (ROCK_BAND). real === 'ring': the 20 m ring beyond the
 * corridor, whose forest is all canopy at any distance (its cheap far trees
 * stand on it, and the gaps between them must read as more forest). The
 * other tracks get the very shader they always had.
 *
 * look: the look's palette (LOOKS) in place of P for the meadow, the forest
 * floor, the earth by the road and the rock, and where the sea is (its
 * level, or null): a band of surf where the cliffs meet the water. bands
 * (the canyon): the rock is the banded rock (bandGLSL), and away from the
 * road anything steeper than about 35 degrees is rock (the mesas' cliffs on
 * the outer ground's 20 m cells, the low steps by the road). Without a look
 * the shader is exactly what it was, and the coast's is what it was before
 * the canyon came (tools/realroad/test/terrain_shader_same.check.js).
 * @param {!THREE.Vector4} box The finely modelled ground (x0, z0, x1, z1)
 *     [m]; cloud shadows lie only outside it.
 * @param {*} wet Truthy after the rain: the ground wet (WET).
 * @param {(boolean|string|undefined)} real A real road's ground: true for
 *     the corridor, 'ring' for the 20 m ring, falsy for the other tracks.
 * @param {!Array<number>=} alt (real === 'ring' only) [a, b], the real
 *     altitude a + b * y of a world height y (RW.alt).
 * @param {{id: string, pal: !Object, sea: ?number, bands: boolean}=} look
 *     A circuit's look (def.look, never a real road).
 * @return {!THREE.MeshStandardMaterial} The material.
 */
function terrainMat(box, wet, real, alt, look) {
  const m = new THREE.MeshStandardMaterial({roughness: 1, metalness: 0});
  const Q = look ? Object.assign(Object.create(P), look.pal) : P;
  const SY = look && look.sea != null;
  const BD = !!(look && look.bands);
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uT = AX.windT;
    sh.uniforms.uBox = {value: box};
    if (SY) sh.uniforms.uSeaY = {value: look.sea};
    if (real === 'ring') sh.uniforms.uAlt = {value: alt || [0, 1]};
    // What changes only over hundreds of metres is worked out per vertex (the
    // outer ground's vertices are 20 m apart): the cloud shadows (kilometres;
    // and nothing inside the modelled ground) and the wobble of the
    // dry-grass line on the high slopes.
    sh.vertexShader =
        sh.vertexShader
            .replace(
                '#include <common>',
                '#include <common>\nvarying vec3 vW; varying vec3 vWN; attribute float aRoad; varying float vRoad; attribute float aGrav; varying float vGrav; varying float vCld; varying float vAltN; uniform float uT; uniform vec4 uBox;\n' +
                    GLSL_NOISE)
            .replace(
                '#include <begin_vertex>',
                `#include <begin_vertex>
          vW = (modelMatrix * vec4(position, 1.0)).xyz; vWN = normalize(mat3(modelMatrix) * normal); vRoad = aRoad; vGrav = aGrav;
          {
            // cloud shadows wander over the mountain sides beyond the valley floor: big soft patches, a few metres a second.
            // Where they lie depends on the place alone (outside the finely modelled ground around the road)
            vec2 cb = max(uBox.xy - vW.xz, 0.0) + max(vW.xz - uBox.zw, 0.0);
            vec2 cw = vW.xz + vec2(uT * 4.2, uT * 2.4);
            float cl = smoothstep(0.05, 0.6, nA(cw * 0.0034) * 0.65 + nA(cw * 0.0012 + vec2(7.0, 3.0)) * 0.35);
            vCld = 0.2 * cl * smoothstep(30.0, 240.0, length(cb));
            vAltN = nA(vW.xz * 0.01) * 40.0;
          }` + (real ? '\n          vFor = aFor;' : '') +
                    (real === true ? '\n          vRock = aRock;' : ''));
    if (real) {
      sh.vertexShader = sh.vertexShader.replace(
          '#include <common>',
          '#include <common>\nattribute float aFor; varying float vFor;' +
              (real === true ? ' attribute float aRock; varying float vRock;' :
                               ''));
    }
    sh.fragmentShader =
        MATTE(sh.fragmentShader)
            .replace(
                '#include <common>',
                '#include <common>\nvarying vec3 vW; varying vec3 vWN; varying float vRoad; varying float vGrav; varying float vCld; varying float vAltN; uniform float uT; uniform vec4 uBox;\n' +
                    (look ? groundGLSL(Q) : GLSL_GROUND) +
                    (wet ? '\n' + GLSL_WET : '') +
                    (SY ? '\nuniform float uSeaY;' : '') +
                    (BD ? bandGLSL(Q) : ''))
            .replace(
                '#include <color_fragment>',
                `#include <color_fragment>
          vec3 g = groundCol(vW.xz);
          // the floor under the forest is darker; the high slopes turn to dry autumn grass
          ${
                    real     ? FOREST_COVER(real === 'ring') :
                        look ? forestNoise(Q) :
                               FOREST_NOISE}
          float steep = smoothstep(0.5, 0.82, 1.0 - vWN.y);${
                    real ?
                        '\n          steep *= 1.0 - 0.8 * fo;      // (a real road: forest grows on the steep slopes too; bare rock only where the cover is not forest)' :
                        ''}
          float rk = nA(vW.xz * 0.09);
          ${
                    BD ?
                        `steep = max(steep, smoothstep(0.17, 0.34, 1.0 - vWN.y) * smoothstep(2.0, 8.0, vRoad));      // (the canyon: the cliffs and steps away from the road)
          g = mix(g, bandC(vW, rk), steep);` :
                        `g = mix(g, mix(${v3(Q.rock)}, ${
                            v3(Q.rockLight)}, 0.5 + 0.5 * rk), steep);`}${
                    real === 'ring' ? '\n          ' + ALPINE_RING : ''}
          g = mix(g, ${
                    v3(wet ? wetJS(Q.earth, WET.earth) :
                             Q.earth)}, smoothstep(0.5, 0.0, vRoad) * 0.45);
          // gravel traps on the circuit: fine grey-beige stones, a soft raked edge into the grass. Only worked out where there can be
          // any: below vGrav -0.61 the edge noise cannot lift it above -0.35, so gm is exactly 0 there and the colour stays as it is
          // the fine stone grain fades out with distance before it can shimmer (taken outside the branch: derivatives need all pixels)
          float fw2 = max(length(dFdx(vW.xz)), length(dFdy(vW.xz)));      // how much ground one pixel covers, along its longer side [m]${
                    real === true ? '\n          ' + CUT_ROCK : ''}
          if (vGrav > -0.61) {
            float gm = smoothstep(-0.35, 0.35, vGrav + (nA(vW.xz * 0.45) - 0.5) * 0.5);
            float pb = mix(0.5, nA(vW.xz * 1.6), 1.0 - smoothstep(0.12, 0.31, fw2)) * 0.55 + mix(0.5, nA(vW.xz * 7.0), 1.0 - smoothstep(0.028, 0.07, fw2)) * 0.45;
            vec3 gc = mix(${v3(P.gravelDark)}, ${
                    v3(P.gravel)}, smoothstep(0.2, 0.85, pb));
            g = mix(g, gc, gm);
          }${
                    SY ? `
          // (a look with the sea) by the water whatever is steeper than about 25 degrees is cliff: rock (the outer ground's 20 m cells draw a cliff
          // as a slope of 45 degrees or less, which the steepness above leaves as grass), and away from the road only
          float cfR = smoothstep(0.08, 0.2, 1.0 - vWN.y) * (1.0 - smoothstep(uSeaY + 14.0, uSeaY + 22.0, vW.y)) * smoothstep(15.0, 30.0, vRoad);
          g = mix(g, mix(${v3(Q.rock)}, ${
                             v3(Q.rockLight)}, 0.5 + 0.5 * rk), cfR);
          // surf where the cliffs meet the water: a broken pale band from the waterline to 60 cm up, on the cliffs only
          g = mix(g, ${v3(SURF_COL)}, (1.0 - smoothstep(0.15, 0.6, vW.y - uSeaY)) * step(uSeaY - 0.3, vW.y) * smoothstep(0.08, 0.2, 1.0 - vWN.y) * (0.45 + 0.4 * nA(vW.xz * 0.7 + vec2(uT * 0.6, 0.0))));` :
                         ''}${
                    wet ? `
          g = wetC(g, ${wetV(WET.grass)});      // after the rain: all of it wet (the earth by the road darker still, above)` :
                          ''}${
                    real === 'ring' ? '\n          ' + ALPINE_SNOW : ''}
          g *= 1.0 - vCld;      // the cloud shadows (vertex shader)
          diffuseColor.rgb = g;`);
    if (real) {
      sh.fragmentShader = sh.fragmentShader.replace(
          '#include <common>',
          '#include <common>\nvarying float vFor;' +
              (real === true       ? ' varying float vRock;' :
                   real === 'ring' ? ' uniform vec2 uAlt;' :
                                     ''));
    }
    if (real === 'ring') {
      sh.fragmentShader = sh.fragmentShader.replace(
          '#include <fog_fragment>', hazeKeep('psKeep', 'psGrey'));
    }
  };
  // For the checks; clones keep it.
  if (real === true) m.userData.rockBand = ROCK_BAND;
  m.customProgramCacheKey = () => (real === 'ring' ? 'ps-terrain5fa' :
                                       real        ? 'ps-terrain5rk' :
                                                     'ps-terrain5') +
      (look ? '-' + look.id + (SY ? '-sea' : '') : '') + (wet ? '-wet' : '');
  return m;
}
// The wet road (after the rain) by graphics level.
// - r: the wet asphalt's roughness; it shapes the low sun's streak on the
//   road (lower: a sharp, bright streak; higher: broader and softer).
// - p: the same in the puddles (nearly a mirror).
// - line: on the paint (smooth, it gleams more than the asphalt).
// - g: the streak's strength.
// - m: how much of the sky the road mirrors (0: none).
// - pud: puddles at all.
// - bk: the bikes mirrored at all (js/wet.js: how sharp and how strong).
// Trash keeps only the darker road and a faint, broad streak.
const WETQ = {
  high: {r: 0.18, p: 0.09, line: 0.15, g: 0.3, m: 1.0, pud: 1, bk: 1},
  medium: {r: 0.2, p: 0.11, line: 0.17, g: 0.28, m: 1.0, pud: 1, bk: 1},
  low: {r: 0.25, p: 0.15, line: 0.21, g: 0.22, m: 0.9, pud: 1, bk: 1},
  // No mirrored bikes (js/wet.js).
  ultra: {r: 0.34, p: 0.24, line: 0.3, g: 0.12, m: 0.75, pud: 1, bk: 0},
  trash: {r: 0.45, p: 0.45, line: 0.45, g: 0.06, m: 0, pud: 0, bk: 0},
};
// Bikes mirrored at once: the length of the road shader's list of their
// contact patches (uMirrorC).
const MIRB = 8;
/**
 * The road's material: asphalt, paint, kerbs, the start and finish line, and
 * optionally dirt, the wet road, an apron and blown sand. A dry road, and a
 * road without an apron or sand, gets exactly the shader it had before
 * those came (tools/circuit/road_shader_same.check.js guards the apron and
 * the sand).
 * @param {number} hw Half the road's width [m].
 * @param {*} loop Truthy on a circuit (kerbs, start line, no centre line).
 * @param {*} kw The track's kerb width (t.kerbW); part of the cache key.
 * @param {number} lapLen The lap's length [m] (where the start line lies).
 * @param {?{tex: !THREE.Texture, range: *}} dirt The packed dirt (Motard
 *     loop): its wear map and the map's range, or null.
 * @param {?{q: string, K: !Object, mir: !Object}} wet Null on a dry road;
 *     after the rain q: the graphics level (WETQ), K: the sky (its colours
 *     are mirrored), mir: the uniforms of the bikes' mirror (uMirror...;
 *     drawn and set in js/wet.js).
 * @param {?Array<number>=} dash [line, period] for the centre line [m] (a
 *     real road: the German rural 6 m line, 12 m gap); default the pass's
 *     9 m half and half.
 * @param {boolean=} apron A circuit with def.apron only: the ribbon carries
 *     aAp, how wide the apron is on either side (left, right) from the
 *     kerb's edge (from the road's edge where there is no kerb; 0: none).
 * @param {?{col: !THREE.Color, wind: !Array<number>}=} sand A circuit whose
 *     look has sand (the canyon): the sand's colour and [x, z] the way the
 *     wind blows. The ribbon carries aSd: how much sand has drifted over the
 *     left and the right edge here (0..1), and the racing line's offset
 *     (vSd.z in the shader), where the tyres sweep it away.
 * @return {!THREE.MeshStandardMaterial} The material.
 */
function roadMat(hw, loop, kw, lapLen, dirt, wet, dash, apron, sand) {
  const m = new THREE.MeshStandardMaterial({
    roughness: 0.92,
    metalness: 0,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const WQ = wet ? WETQ[wet.q] || WETQ.high : null;
  const AP = !!(loop && apron);
  const SD = loop && sand ? sand : null;
  m.onBeforeCompile = (sh) => {
    sh.vertexShader =
        sh.vertexShader
            .replace(
                '#include <common>',
                '#include <common>\nattribute vec2 aRd; varying vec2 vR; attribute vec3 aKb; varying vec3 vKb;' +
                    (wet ? ' attribute float aWd; varying float vWd;' : '') +
                    (AP ? ' attribute vec2 aAp; varying vec2 vAp;' : '') +
                    (SD ?
                         ' attribute vec3 aSd; varying vec3 vSd; varying vec2 vPw;' :
                         ''))
            .replace(
                '#include <begin_vertex>',
                '#include <begin_vertex>\nvR = aRd; vKb = aKb;' +
                    (wet ? ' vWd = aWd;' : '') + (AP ? ' vAp = aAp;' : '') +
                    (SD ?
                         ' vSd = aSd; vPw = (modelMatrix * vec4(transformed, 1.0)).xz;' :
                         ''));
    if (SD) sh.uniforms.uT = AX.windT;
    if (dirt) {
      sh.uniforms.uDirt = {value: dirt.tex};
      sh.uniforms.uDirtR = {value: dirt.range};
    }
    if (wet) {
      const K = wet.K;
      Object.assign(
          sh.uniforms, {
            uWTop: {value: K.top},
            uWTopSun: {value: K.topSun},
            uWWarm: {value: K.hazeWarm},
            uWCool: {value: K.hazeCool},
            uWDisc: {value: K.sunDisc},
            uWGrad: {value: K.grad},
          },
          wet.mir);
    }
    // After the rain: the sky the road mirrors (the sky dome's own colours,
    // without the sun's disc: the light's streak is that), and the bikes'
    // mirror (js/wet.js; on only with uMirrorOn).
    // - uMirror, uMirrorD: their picture and its depth.
    // - uMirrorPx: one over the frame's size in pixels (zw: one of the
    //   picture's pixels).
    // - uMirrorP: the lens (x, y scale, near, far).
    // - uMirrorQ: the blur at the contact patches and its growth per metre
    //   from them [m], the distance it fades out over [m], its strength.
    // - uMirrorC, uMirrorA: each bike's contact patches in view space: the
    //   middle between them (w: how much that bike is mirrored), and half
    //   the way from there to the front one.
    const WET_PARS = !wet ?
        '' :
        `
        varying float vWd; uniform vec3 uWTop; uniform vec3 uWTopSun; uniform vec3 uWWarm; uniform vec3 uWCool; uniform vec3 uWDisc; uniform float uWGrad;
        uniform sampler2D uMirror; uniform sampler2D uMirrorD; uniform float uMirrorOn; uniform vec4 uMirrorPx; uniform vec4 uMirrorP; uniform vec4 uMirrorQ; uniform vec4 uMirrorC[${
            MIRB}]; uniform vec3 uMirrorA[${MIRB}];
        vec3 wSky(vec3 d){
          float sd = clamp(dot(d, ${
            SUNV}) * 0.5 + 0.5, 0.0, 1.0), h = clamp(d.y, 0.0, 1.0), s = max(dot(d, ${
            SUNV}), 0.0);
          vec3 c = mix(mix(uWCool, uWWarm, pow(sd, 1.7)), mix(uWTop, uWTopSun, pow(sd, 3.0)), pow(h, uWGrad));
          return c + uWDisc * (pow(s, 12.0) * 0.022 + pow(s, 120.0) * 0.05);
        }
`;
    // The dirt's own noise (a hash: no pattern repeats) and its surface: ruts
    // pressed in by the tyres, low humps and clods, grit up close.
    const DIRT_PARS =
        !dirt ? '' : `uniform sampler2D uDirt; uniform vec4 uDirtR;
        float dH21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float dVn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(dH21(i), dH21(i + vec2(1.0, 0.0)), f.x), mix(dH21(i + vec2(0.0, 1.0)), dH21(i + vec2(1.0, 1.0)), f.x), f.y); }
        float dWear(vec2 r){ return texture2D(uDirt, vec2((r.y - uDirtR.x) / (uDirtR.y - uDirtR.x), r.x / uDirtR.z + 0.5)).r; }
        vec2 dRot(vec2 r){ return vec2(0.8 * r.y - 0.6 * r.x, 0.6 * r.y + 0.8 * r.x); }      // the noise's grid lies askew to the road: no rows of clods
        float dBl(float f, float fw){ return 1.0 - smoothstep(0.2 / f, 0.5 / f, fw); }      // a pattern of f per metre, seen with fw metres a pixel: 1 sharp ... 0 gone (before it can alias)
        float dHgt(vec2 r, float fw){ vec2 q = dRot(r); return -0.11 * dWear(r) + 0.035 * mix(0.5, dVn(q * 0.9), dBl(0.9, fw)) + 0.014 * mix(0.5, dVn(q * 4.5), dBl(4.5, fw)) + 0.006 * mix(0.5, dVn(q * 17.0), dBl(17.0, fw)); }
`;
    const DIRT_COL = !dirt ?
        '' :
        `
          // packed dirt (Motard loop). The asphalt runs out into it along a ragged edge. Where tyres have gone the earth is pressed
          // and damp (darker), beside a rut lie the crumbs it threw up (lighter); clods and small stones show up close
          float dAmt = smoothstep(0.3, 0.7, vKb.z + (dVn(dRot(vR) * 1.1) - 0.5) * 0.55);
          float dFw = max(length(dFdx(vR)), length(dFdy(vR)));
          {
            float w = dWear(vR), wn = 0.5 * (dWear(vR + vec2(0.13, 0.0)) + dWear(vR - vec2(0.13, 0.0)));
            vec2 dq = dRot(vR);
            float tone = dVn(dq * 0.22) * 0.6 + dVn(dq * 0.9) * 0.4;
            vec3 dc = mix(${v3(P.dirtDark)}, ${
            v3(P.dirt)}, smoothstep(0.2, 0.8, tone));
            dc *= 0.9 + 0.2 * mix(0.5, dVn(dq * 4.5), dBl(4.5, dFw));
            dc *= 1.0 - 0.16 * dBl(11.0, dFw) * smoothstep(0.7, 0.86, dVn(dq * 11.0 + 3.7));
            dc = mix(dc, ${v3(P.dirtMoist)}, smoothstep(0.04, 0.85, w) * 0.72);
            dc = mix(dc, ${v3(P.dirtCrumb)}, clamp((wn - w) * 2.2, 0.0, 0.5));${
            wet ?
                `
            dc = mix(dc, ${
                    v3(P.dirtMoist)}, 0.45);      // after the rain: all of it damp and dark (no mirror: it stays dirt)` :
                ''}
            c = mix(c, dc, dAmt);
          }`;
    // The apron: asphalt run-off behind the kerb (SURF.RUNOFF), a little
    // lighter than the road and of a coarser grain (the grain fades out with
    // distance before it can shimmer), its outer half painted green; the
    // paint's inner edge wanders a little and is worn thin in places. It
    // starts where the kerb ends (where none is painted, at the road's edge:
    // the white line stays) and runs to the ribbon's end. apP: the green
    // paint (wet: it gleams like the lines).
    const APRON_COL = !AP ?
        '' :
        `
          float apW = l < 0.0 ? vAp.x : vAp.y, apI = ${
            hw.toFixed(
                2)} + kb * step(0.3, kb), apO = ${hw.toFixed(2)} + kb + apW;
          float apF = max(fwidth(l), fwidth(vR.y)), apA = smoothstep(apI - aa, apI + aa, al) * smoothstep(0.0, 0.3, apW);
          vec3 apC = ${
            v3(P.road)} * 1.12 * (1.0 + 0.06 * nA(vec2(vR.y * 0.7 + 1.3, l * 0.9)) + 0.07 * nA(vec2(vR.y * 3.7, l * 3.7 - 2.1)) * (1.0 - smoothstep(0.05, 0.14, apF)));
          float apE = 0.5 * (apI + apO) + 0.07 * nA(vec2(vR.y * 1.3, 0.7)) + 0.03 * nA(vec2(vR.y * 5.3, 2.9));
          float apP = smoothstep(apE - 0.04 - aa, apE + 0.04 + aa, al);
          apP *= 1.0 - 0.4 * (1.0 - smoothstep(apE, apE + 0.45, al)) * smoothstep(-0.2, 0.6, nA(vec2(vR.y * 4.1, l * 6.3))) * (1.0 - smoothstep(0.05, 0.14, apF));
          apC = mix(apC, ${
            v3(C(
                '#3f7a4a'))} * (0.95 + 0.05 * nA(vec2(vR.y * 0.5, l * 0.6))), apP);
          c = mix(c, apC, apA); apP *= apA;`;
    // Sand blown on to the road (SD): fine, pale sand lying thin, come in
    // over the edge the wind blows across (vSd: how much on either side).
    // Densest from the edge (the shoulder, the apron) over the first one or
    // two metres, about half the asphalt covered, then thinning out across
    // the lane to bare asphalt by a third to a half of the road's width: the
    // further, the more there is (the drift's ends ease in). In the wind's
    // own coordinates (sdW, world metres along and across it): its tails, the
    // reach wavering in long streaks along the wind; broken edges (noise
    // across them); ripples across the wind 0.15-0.27 m apart, gone before
    // they could shimmer (sdB: by the pixel's size). Swept away where the
    // tyres run (the racing line, vSd.z), kept off the kerb's paint. Dry: a
    // faint veil of sand drifting across with the wind, slow and soft. Wet:
    // damp and darker, never a mirror (wDry). sdA: how much of the road it
    // covers here.
    // The sand's own noise: smooth value noise on a hash of whole cells, kept
    // small (mod 289) so it stays exact far from the origin.
    const SAND_PARS =
        `float sH(vec2 i){ vec3 p = fract(vec3(mod(i, 289.0).xyx) * 0.1031); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
        float sVn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(sH(i), sH(i + vec2(1.0, 0.0)), f.x), mix(sH(i + vec2(0.0, 1.0)), sH(i + vec2(1.0, 1.0)), f.x), f.y); }
`;
    const SAND_COL = !SD ?
        '' :
        `
          float sdA = 0.0;
          {
            // (the wind's coordinates and their size on the screen first, outside the branch: derivatives only in uniform control flow)
            const vec2 WD = vec2(${SD.wind[0].toFixed(4)}, ${
            SD.wind[1].toFixed(4)});
            vec2 sdW = vec2(dot(vPw, WD), dot(vPw, vec2(-WD.y, WD.x)));
            float sdF = max(fwidth(sdW.x), fwidth(sdW.y));
            float sdB1 = 1.0 - smoothstep(0.03, 0.068, sdF), sdB2 = 1.0 - smoothstep(0.054, 0.12, sdF), sdB3 = 1.0 - smoothstep(0.25, 0.6, sdF);
            float sdZ = l < 0.0 ? vSd.x : vSd.y;
            if (sdZ > 0.001) {
              float u = ${hw.toFixed(2)} - al;
              float st = sVn(vec2(sdW.x * 0.11, sdW.y * 0.75)) * 1.3 + sVn(vec2(sdW.x * 0.3 + 17.0, sdW.y * 2.1)) * 0.7 - 1.0;
              float r1 = sdZ * (5.0 + 2.0 * st), r0 = r1 * 0.3;
              float pr = 1.0 - smoothstep(r0, r1, u);
              float br = sVn(vec2(sdW.x * 0.6 + 41.0, sdW.y * 1.5)) * 1.3 + sVn(vec2(sdW.x * 2.0 + 7.0, sdW.y * 4.6 + 3.0)) * 0.7 * sdB3 - 0.65 - 0.35 * sdB3;
              float sdM = clamp(pr * 1.35 + br * 0.5 - 0.3, 0.0, 1.0);
              sdM *= sdM * (3.0 - 2.0 * sdM);
              float wear = 1.0 - 0.72 * (1.0 - smoothstep(0.2, 0.95, abs(l - vSd.z)));
              sdA = sdM * mix(0.32, 0.68, pr) * (0.45 + 0.55 * sdZ) * wear;
              sdA = mix(sdA, max(sdA, 0.72 * sdZ * (0.8 + 0.2 * br)), 1.0 - smoothstep(-0.3, 0.1, u));
              sdA *= 1.0 - 0.8 * inK * step(0.3, kb);
              float rp = sin(sdW.x * 41.9 + 2.2 * nA(vec2(sdW.x * 0.9, sdW.y * 2.6))) * 0.6 * sdB1 + sin(sdW.x * 23.3 - sdW.y * 3.1 + 1.7 * nA(vec2(sdW.y * 1.4 + 2.0, sdW.x * 0.6))) * 0.4 * sdB2;
              vec3 sdC = ${
            v3(SD.col)} * (0.95 + 0.07 * nA(vec2(sdW.x * 0.31, sdW.y * 0.8 + 5.0)));
              sdC *= 1.0 + 0.09 * rp * smoothstep(0.25, 0.7, sdM);${
            wet ? `
              sdC *= vec3(0.6, 0.55, 0.5);      // after the rain: damp sand, darker` :
                  `
              float vl = smoothstep(0.35, 0.95, nA(vec2((sdW.x - uT * 1.4) * 0.16, sdW.y * 1.3 + 0.6)) * 0.6 + nA(vec2((sdW.x - uT * 2.1) * 0.37 + 1.9, sdW.y * 2.9)) * 0.4);
              sdA = max(sdA, 0.1 * vl * sdZ * (1.0 - smoothstep(r1 * 0.8, r1 * 1.5, u)) * wear);      // (the veil drifting across with the wind)`}
              c = mix(c, sdC, sdA);
            }
          }`;
    sh.fragmentShader =
        sh.fragmentShader
            .replace(
                '#include <common>',
                '#include <common>\nvarying vec2 vR; varying vec3 vKb;\n' +
                    (AP ? 'varying vec2 vAp;\n' : '') +
                    (SD ?
                         'varying vec3 vSd; varying vec2 vPw; uniform float uT;\n' +
                             SAND_PARS :
                         '') +
                    GLSL_NOISE + '\n' + DIRT_PARS + WET_PARS)
            .replace(
                '#include <color_fragment>',
                `#include <color_fragment>
          float l = vR.x, al = abs(l), aa = fwidth(l) * 1.2;
          vec3 c = ${v3(P.road)};
          // two softly polished wheel tracks per lane, a few calm repair patches
          c *= 1.0 - 0.06 * (smoothstep(0.55, 0.0, abs(al - 0.95)) + smoothstep(0.55, 0.0, abs(al - 2.4)));
          c *= 1.0 - 0.05 * smoothstep(0.55, 0.9, nA(vec2(vR.y * 0.11, l * 0.35)));
          float edge = smoothstep(${(hw - 0.34).toFixed(2)} - aa, ${
                    (hw - 0.34).toFixed(2)} + aa, al) * (1.0 - smoothstep(${
                    (hw - 0.18).toFixed(
                        2)} - aa, ${(hw - 0.18).toFixed(2)} + aa, al));
          float dash = ${
                    loop ? '0.0' :
                           (dash ? `step(${
                                       (1 - dash[0] / dash[1])
                                           .toFixed(4)}, fract(vR.y / ${
                                       dash[1].toFixed(1)}))` :
                                   'step(0.5, fract(vR.y / 9.0))') +
                            ' * (1.0 - smoothstep(0.07 - aa, 0.07 + aa, al))'};
          ${loop ? '' : `// (a real road: a side open to a parking bay, aKb - its edge line broken, a metre painted and a metre left out)
          float op = l < 0.0 ? vKb.x : vKb.y; edge *= 1.0 - op * step(0.5, fract(vR.y / 2.0));`}
          c = mix(c, ${v3(P.roadLine)}, max(edge, dash) * 0.88);
          vec3 sh2 = ${
                    v3(P.shoulder)} * (0.94 + 0.08 * nA(vec2(vR.y * 0.4, l * 1.3)));
          ${
                    loop ?
                        `
          // kerbs: red and white blocks a metre long, a thin dark joint between them, slightly worn on the inner edge
          float kb = l < 0.0 ? vKb.x : vKb.y, ya = fwidth(vR.y) * 1.2, ph = fract(vR.y / 2.0);
          float blk = smoothstep(0.5 - ya, 0.5 + ya, ph) * (1.0 - smoothstep(1.0 - ya, 1.0, ph)) + (1.0 - smoothstep(0.0, ya, ph)) * 0.0;
          vec3 kc = mix(${v3(P.kerbWhite)}, ${v3(P.kerbRed)}, blk);
          kc *= 1.0 - 0.35 * (1.0 - smoothstep(0.0, ya * 2.0, abs(ph - 0.5))) - 0.35 * (1.0 - smoothstep(0.0, ya * 2.0, min(ph, 1.0 - ph)));
          kc *= 0.9 + 0.1 * nA(vec2(vR.y * 0.7, l * 3.0));
          // (kb: how wide this side's kerb is, wider in the quick bends; where one ends it narrows to nothing over the last metre)
          float inK = smoothstep(${hw.toFixed(2)} - aa, ${
                            hw.toFixed(2)} + aa, al) * (1.0 - smoothstep(${
                            hw.toFixed(
                                2)} + kb - aa, ${hw.toFixed(2)} + kb + aa, al));
          c = mix(c, sh2, smoothstep(${hw.toFixed(2)} - aa, ${
                            hw.toFixed(2)} + aa, al));${APRON_COL}
          c = mix(c, kc, inK * step(0.3, kb));
          // the start and finish line: a chequered band across the road
          float sd0 = min(vR.y, ${
                            lapLen.toFixed(
                                2)} - vR.y), ln = 1.0 - smoothstep(0.6 - ya, 0.6 + ya, sd0);
          float chk = mod(floor((vR.y + 0.6) / 0.4) + floor((l + 20.0) / 0.4), 2.0);
          c = mix(c, mix(${v3(P.kerbWhite)}, vec3(0.03), chk), ln * (1.0 - smoothstep(${
                            hw.toFixed(2)} - aa, ${hw.toFixed(2)} + aa, al)));
${DIRT_COL}${SAND_COL}` :
                        `
          c = mix(c, sh2, smoothstep(${hw.toFixed(2)} - aa, ${
                            hw.toFixed(2)} + aa, al) * (1.0 - op));`}
          diffuseColor.rgb = c;${
                    !wet ?
                        '' :
                        `
          // after the rain: the asphalt soaked dark, the paint less so (the water lies on it as a film and it gleams). Puddles where
          // the water gathers: calm, closed patches, more toward the edges and in the road's dips (vWd), darker still (not on Trash)
          float wDry = ${
                            dirt   ? 'dAmt' :
                                SD ? 'sdA' :
                                     '0.0'}, wPud = 0.0;
          float wPaint = clamp(max(edge, dash)${
                            loop ?
                                ` + inK * step(0.5, kb) + ln * (1.0 - smoothstep(${
                                    hw.toFixed(
                                        2)} - aa, ${hw.toFixed(2)} + aa, al))` :
                                ''}${AP ? ' + apP' : ''}, 0.0, 1.0);${
                            WQ.pud ?
                                `
          {
            float pn = nA(vec2(vR.y * 0.15, l * 0.55)) * 0.6 + nA(vec2(vR.y * 0.37 + 3.1, l * 1.3 - 1.7)) * 0.4;
            pn += 0.45 * smoothstep(${(hw * 0.4).toFixed(2)}, ${
                                    (hw + 0.3).toFixed(2)}, al) + 0.45 * vWd;
            float pw = 0.05 + fwidth(pn);      // a soft rim, never thinner than a pixel or two: no crawling edge
            wPud = smoothstep(0.7 - pw, 0.7 + pw, pn) * (1.0 - wDry);
          }` :
                                ''}
          diffuseColor.rgb *= mix(mix(mix(0.5, 0.82, wPaint), 0.28, wPud), 1.0, wDry);`}`);
                    // Wet: smooth where the water lies (most in the puddles),
                    // the dirt as rough as ever.
                    if (wet) {
                      sh.fragmentShader = sh.fragmentShader.replace(
                          '#include <roughnessmap_fragment>',
                          `#include <roughnessmap_fragment>
          roughnessFactor = mix(mix(mix(${WQ.r.toFixed(2)}, ${
                              WQ.line.toFixed(2)}, wPaint), ${
                              WQ.p.toFixed(
                                  2)}, wPud), roughnessFactor, wDry);`);
                    }
                    // Relief on the dirt: the light falls on the surface dHgt()
                    // describes. The ruts follow the wear map, so they are
                    // always there; clods and grit fade out with distance
                    // before they can shimmer.
                    if (dirt) {
                      sh.fragmentShader = sh.fragmentShader.replace(
                          '#include <normal_fragment_maps>',
                          `#include <normal_fragment_maps>
        {
          // the slope of the surface from samples either side (in road metres), then carried to the screen: smooth across the
          // wear map's texels (the slope of the filtered map itself, taken per pixel block, showed every texel as a step)
          const float E = 0.03;
          float h0 = dHgt(vR, dFw);
          vec2 g = vec2(dHgt(vR + vec2(E, 0.0), dFw) - dHgt(vR - vec2(E, 0.0), dFw), dHgt(vR + vec2(0.0, E), dFw) - dHgt(vR - vec2(0.0, E), dFw)) / (2.0 * E);
          vec2 rx = dFdx(vR), ry = dFdy(vR);
          vec2 dHd = dAmt * vec2(dot(g, rx), dot(g, ry)) + h0 * vec2(dFdx(dAmt), dFdy(dAmt));
          vec3 sp = -vViewPosition, sx = dFdx(sp), sy = dFdy(sp), r1 = cross(sy, normal), r2 = cross(normal, sx);
          float det = dot(sx, r1) * (float(gl_FrontFacing) * 2.0 - 1.0);
          normal = normalize(abs(det) * normal - sign(det) * (dHd.x * r1 + dHd.y * r2));
        }`);
                    }
                    // On the circuit the low sun must not turn the asphalt
                    // white: less specular from sun and sky (the loop factors
                    // here, wet and dry).
                    if (wet) {
                      sh.fragmentShader = sh.fragmentShader.replace(
                          '#include <lights_fragment_end>',
                          `#include <lights_fragment_end>
        {   // after the rain: the low sun's streak is the light's own highlight on the smooth wet surface (shadowed like the light: a
            // tree's shadow breaks it). The sky mirrored over the asphalt's colour, more at a flat angle (Fresnel), most in the puddles
          reflectedLight.directSpecular *= mix(${WQ.g.toFixed(2)}, ${
                              loop ? '0.4' : '1.0'}, wDry);${
                              SD ? `
          reflectedLight.directSpecular *= 1.0 - 0.75 * sdA; reflectedLight.indirectSpecular *= 1.0 - 0.5 * sdA;      // (the sand: matte)` :
                                   ''}${
                              loop ? `
          reflectedLight.indirectSpecular *= mix(1.0, 0.55, wDry);` :
                                     ''}${
                              WQ.m ? `
          float wNV = saturate(dot(geometry.normal, geometry.viewDir)), wM = (0.02 + 0.98 * pow(1.0 - wNV, 5.0)) * mix(0.4, 1.0, wPud) * ${
                                         WQ.m.toFixed(2)} * (1.0 - wDry);
          vec3 wR = inverseTransformDirection(reflect(-geometry.viewDir, geometry.normal), viewMatrix);
          reflectedLight.directDiffuse *= 1.0 - wM; reflectedLight.indirectDiffuse *= 1.0 - wM;
          reflectedLight.indirectSpecular += wSky(normalize(vec3(wR.x, max(wR.y, 0.0), wR.z))) * wM;${
                                         WQ.bk ? `
          if (uMirrorOn > 0.5) {
            // the bikes mirrored (js/wet.js): their picture under the road, read where this pixel is (it is drawn flipped left to
            // right). Softer and fainter the further this road is from the nearest bike's contact patches (the line between them)
            vec3 wVp = -vViewPosition; float wDc = 1e4, wFc = 0.0;
            for (int i = 0; i < ${MIRB}; i++) {
              vec3 a = uMirrorA[i], q = wVp - uMirrorC[i].xyz; float d = length(q - a * clamp(dot(q, a) / max(dot(a, a), 1e-4), -1.0, 1.0));
              wDc = min(wDc, d); wFc = max(wFc, uMirrorC[i].w * (1.0 - smoothstep(0.0, uMirrorQ.z, d)));
            }
            // the blur: from its size on the screen, the level of the picture's mipmaps to read (as a bias on the level the
            // graphics card picks itself: one pixel here is one pixel of the frame); a few samples round it smooth the steps
            vec2 wUv = vec2(1.0 - gl_FragCoord.x * uMirrorPx.x, gl_FragCoord.y * uMirrorPx.y), wRu = max((uMirrorQ.x + uMirrorQ.y * wDc) * mix(1.0, 0.5, wPud) * uMirrorP.xy / vViewPosition.z, uMirrorPx.zw);      // (sharper in the puddles' still water; at least one of the picture's pixels: its steps never show)
            float wLb = min(log2(max(wRu.y / uMirrorPx.y, 1e-3)), 7.0);
            vec4 wAcc = vec4(0.0);
            for (int i = 0; i < 5; i++) {
              vec2 st = wUv + (i == 0 ? vec2(0.0) : vec2(i == 1 || i == 2 ? 0.5 : -0.5, i == 1 || i == 3 ? 0.5 : -0.5) * wRu);
              // only where the mirrored bike lies beneath this road: not on a road further down that is behind it on the screen
              float z = -perspectiveDepthToViewZ(texture2D(uMirrorD, st).r, uMirrorP.z, uMirrorP.w);
              wAcc += texture2D(uMirror, st, wLb) * step(vViewPosition.z * 0.99 - 0.3, z);
            }
            wAcc /= 5.0;
            // its colour (the picture holds the finished, display colours of the bikes: back to light), how much of it there is
            // here, and how much the wet road mirrors it: by Fresnel, most in the puddles
            vec3 wBc = pow(wAcc.rgb / max(wAcc.a, 1e-3), vec3(2.2));
            float wA = wAcc.a * wFc * uMirrorQ.w * (1.0 - wDry), wK = wA * min(0.92, (0.4 + 0.6 * pow(1.0 - wNV, 3.0)) * mix(0.6, 1.0, wPud));
            reflectedLight.directDiffuse *= 1.0 - wK; reflectedLight.indirectDiffuse *= 1.0 - wK;
            reflectedLight.indirectSpecular = mix(reflectedLight.indirectSpecular, wBc, wK);
            reflectedLight.directSpecular *= 1.0 - wA;      // the bike stands between this road and the sun's reflection: it cuts the streak
          }` :
                                                 ''}` :
                                     ''}
        }`);
                    } else if (loop) {
                      sh.fragmentShader = sh.fragmentShader.replace(
                          '#include <lights_fragment_end>',
                          '#include <lights_fragment_end>\n reflectedLight.directSpecular *= 0.4; reflectedLight.indirectSpecular *= 0.55;' +
                              (SD ?
                                   '\n reflectedLight.directSpecular *= 1.0 - 0.75 * sdA; reflectedLight.indirectSpecular *= 1.0 - 0.5 * sdA;' :
                                   ''));
                    }
  };
  // The lap length is baked into the shader, so it is part of the key.
  m.customProgramCacheKey = () => 'ps-road' +
      (loop ? '-loop' + hw + '-' + kw + '-' + lapLen.toFixed(2) : '') +
      (dirt ? '-dirt' : '') + (wet ? '-wet-' + wet.q : '') +
      (dash ? '-dash' + dash.join('/') : '') + (AP ? '-apron' : '') +
      (SD ? '-sand' + SD.wind.join('/') : '');
  return m;
}
// dry-stone wall: flat stones laid in courses that rise and dip a little
// along the wall; every stone its own length and tone, narrow soft joints, a
// light upper and a darker lower edge. The pattern is painted once into a
// real texture (12.8 m x 3.2 m, 320 px per metre, repeating without a seam)
// and the graphics card filters it like any texture: full detail up close,
// and with distance it settles evenly, sharp along the courses even at a flat
// angle.
// Nothing is switched or faded by hand.
let STONE_TEX = null;
function stoneTexture(renderer) {
  if (STONE_TEX) return STONE_TEX;
  const W = 4096;
  const H = 1024;
  const PPM = 320;
  const LEN = W / PPM;
  const RH = 0.2;
  const ROWS = Math.round(H / PPM / RH);
  const data = new Uint8Array(W * H * 4);
  const hsh = (a, b) => {
    const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
    return v - Math.floor(v);
  };
  const mod = (a, n) => ((a % n) + n) % n;
  const sr = (v) => {
    v = clamp(v, 0, 1);
    return Math.round(
        (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055) *
        255);
  };
  const kU = 2 * Math.PI / LEN;
  const kV = 2 * Math.PI / (H / PPM);
  const A = P.stoneA;
  const B = P.stoneB;
  // Per course: stone count, a shift, and where each stone ends (so courses
  // close exactly after 12.8 m).
  const rows = [];
  for (let r = 0; r < ROWS; r++) {
    const n = Math.round(LEN / (0.34 + 0.2 * hsh(r, 3.7)));
    const e = [];
    for (let i = 0; i <= n; i++) {
      e.push(i + (hsh(mod(i, n), r + 0.37) - 0.5) * 0.64);
    }
    rows.push({n, L: LEN / n, off: hsh(r, 9.1), e});
  }
  // Per stone: its tone.
  const tone = rows.map((R, r) => {
    const t = [];
    for (let i = 0; i < R.n; i++) {
      const h1 = hsh(i + 0.3, r * 1.7 + 0.3);
      const h2 = (h1 * 17.13) % 1;
      const h3 = (h1 * 91.7) % 1;
      const k = 0.93 + 0.14 * h2;
      let cr = (A.r + (B.r - A.r) * h1) * k;
      let cg = (A.g + (B.g - A.g) * h1) * k;
      let cb = (A.b + (B.b - A.b) * h1) * k;
      if (h3 > 0.8) {
        cr *= 1.056;
        cg *= 0.992;
        cb *= 0.92;
      } else if (h3 < 0.16) {
        cr *= 0.944;
        cg *= 0.968;
        cb *= 1.024;
      }
      t.push([cr, cg, cb]);
    }
    return t;
  });
  const ss = (a, b, x) => {
    const q = clamp((x - a) / (b - a), 0, 1);
    return q * q * (3 - 2 * q);
  };
  for (let y = 0; y < H; y++) {
    const v = (y + 0.5) / PPM;
    const vb = (v + 0.034 * Math.sin(v * kV * 5 + 0.6)) / RH;
    for (let x = 0; x < W; x++) {
      const u = (x + 0.5) / PPM;
      const vw =
          vb + 0.13 * Math.sin(u * kU * 2) + 0.06 * Math.sin(u * kU * 5 + 1.3);
      const rw = Math.floor(vw);
      const fy = vw - rw;
      const r = mod(rw, ROWS);
      const R = rows[r];
      const xx = u / R.L + R.off;
      let i = Math.floor(xx);
      const f = xx - i;
      i = mod(i, R.n);
      let e0 = R.e[i] - i;
      let e1 = R.e[i + 1] - i;
      if (f < e0) {
        i = mod(i - 1, R.n);
        e1 = e0;
        e0 = R.e[i] - i - 1;
      } else if (f > e1) {
        i = mod(i + 1, R.n);
        e0 = e1;
        e1 = R.e[i + 1] - i + 1;
      }
      const dEnd = Math.min(f - e0, e1 - f) * R.L;
      const dEdge = Math.min(dEnd, Math.min(fy, 1 - fy) * RH);
      const joint = 1 - ss(0.0055, 0.0095, dEdge);
      const t = tone[r][i];
      const up = ss(0.78, 1, fy) * (1 - joint);
      const low = 1 - ss(0, 0.3, fy);
      const k = (1 + 0.07 * up - 0.06 * low - 0.05 * (1 - ss(0, 0.03, dEnd))) *
          (1 - 0.3 * joint);
      const o = (y * W + x) * 4;
      data[o] = sr(t[0] * k);
      data[o + 1] = sr(t[1] * k);
      data[o + 2] = sr(t[2] * k);
      data[o + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
  tex.encoding = THREE.sRGBEncoding;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = renderer ? renderer.capabilities.getMaxAnisotropy() : 8;
  tex.needsUpdate = true;
  tex.metres = [LEN, H / PPM];
  return (STONE_TEX = tex);
}
function stoneMat(renderer, wet) {
  const tex = stoneTexture(renderer);
  const m = new THREE.MeshStandardMaterial(
      {map: tex, roughness: 0.96, metalness: 0, side: THREE.DoubleSide});
  m.onBeforeCompile = (sh) => {
    // The wall's own coordinates (metres along, metres up) address the
    // texture; the foot of the wall is a little darker.
    sh.vertexShader =
        sh.vertexShader
            .replace(
                '#include <common>',
                '#include <common>\nattribute vec2 aSt; varying float vFoot;')
            .replace(
                '#include <uv_vertex>',
                `vUv = aSt / vec2(${tex.metres[0].toFixed(3)}, ${
                    tex.metres[1].toFixed(3)}); vFoot = aSt.y;`);
    sh.fragmentShader =
        MATTE(sh.fragmentShader)
            .replace(
                '#include <common>',
                '#include <common>\nvarying float vFoot;' +
                    (wet ? '\n' + GLSL_WET : ''))
            .replace(
                '#include <map_fragment>',
                '#include <map_fragment>\ndiffuseColor.rgb *= 1.0 - 0.12 * (1.0 - smoothstep(0.0, 0.5, vFoot));' +
                    (wet ? `\ndiffuseColor.rgb = wetC(diffuseColor.rgb, ${
                               wetV(WET.stone)});` :
                           ''));
  };
  m.customProgramCacheKey = () => 'ps-stone4' + (wet ? '-wet' : '');
  return m;
}
// The grass tufts' material.
// fade: where the meadow fades out, [from, to] in metres (130-220 m, less on
//     Ultra low and Trash).
// wind: a look with wind (the coast): its direction, a THREE.Vector2. The
//     sway rises and falls with the breeze's gusts (psWind). Without it the
//     shader is exactly the windless one.
// lite: the wind on one noise (WIND_LITE: Ultra low and Trash).
function grassMat(fade, wet, wind, lite) {
  const fd = fade || [130, 220];
  const m = new THREE.MeshStandardMaterial(
      {roughness: 1, metalness: 0, side: THREE.DoubleSide});
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uT = AX.windT;
    if (wind) sh.uniforms.uWD = {value: wind};
    sh.vertexShader =
        sh.vertexShader
            .replace(
                '#include <common>',
                '#include <common>\nattribute float aT; attribute vec3 aGN; attribute float aRk; attribute vec3 aGC; varying float vT; varying vec3 vGC; uniform float uT;' +
                    (wind ? '\nuniform vec2 uWD;\n' + GLSL_NOISE +
                             (lite ? WIND_LITE : WIND_GLSL) :
                            ''))
            .replace(
                '#include <defaultnormal_vertex>',
                'vec3 transformedNormal = normalMatrix * aGN;')
            .replace(
                '#include <begin_vertex>',
                `#include <begin_vertex>
          vT = aT;
          vec3 ip = instanceMatrix[3].xyz;
          vGC = aGC;      // the meadow's colour where the tuft stands: worked out once per tuft when the world is built (groundColJS)
          float cd = distance(ip, cameraPosition);
          transformed.y *= 1.0 - smoothstep(${fd[0].toFixed(1)}, ${
                    fd[1].toFixed(1)}, cd);
          // far meadows carry fewer tufts (see update). A tuft does not pop in when its turn comes: it grows out of the ground
          // over the last stretch, each one at its own distance (aRk is its place in the queue)
          float gf = clamp(pow(45.0 / max(45.0, cd), 1.6), 0.1, 1.0);
          transformed.y *= smoothstep(aRk - 0.08, aRk + 0.02, gf);
          transformed.xz *= 1.0 + cd / 22.0;
          float w = sin(uT * 1.6 + ip.x * 0.19 + ip.z * 0.13) * 0.6 + sin(uT * 2.9 + ip.x * 0.6) * 0.25;${
                    wind ? `
          w *= 0.7 + 0.9 * psWind(ip.xz, 0.0).x;      // (the wind: stronger in the gusts)` :
                           ''}
          transformed.x += w * aT * aT * 0.11; transformed.z += w * aT * aT * 0.06;`);
    sh.fragmentShader =
        MATTE(sh.fragmentShader)
            .replace(
                '#include <normal_fragment_begin>',
                THREE.ShaderChunk.normal_fragment_begin.replace(
                    /normal = normal \* faceDirection;/g, ''))
            .replace(
                '#include <common>',
                '#include <common>\nvarying float vT; varying vec3 vGC;\n' +
                    (wet ? GLSL_WET + '\n' : ''))
            .replace(
                '#include <color_fragment>',
                `#include <color_fragment>
          vec3 g = ${
                    wet ? `wetC(vGC, ${wetV(WET.grass)})` :
                          'vGC'} * diffuseColor.rgb;
          diffuseColor.rgb = g * mix(0.94, 1.24, vT * vT) + vec3(0.012, 0.01, 0.0) * vT;`);
  };
  m.customProgramCacheKey = () => 'ps-grass5|' + fd.join(',') +
      (wet ? '-wet' : '') + (wind ? '-wind' + (lite ? '-lite' : '') : '');
  return m;
}
// The breeze off the water (a look with wind: the coast, right by the sea),
// for the vertex shaders of the trees and the grass. Needs nA, uT and uWD
// (the direction it blows, unit, world xz). At a place p (world xz):
//   x  the gust, 0..1: swells of about 14 s rolling inland at 5 m/s, their
//      fronts bent by a slow noise;
//   y  the sway, -1..1: about 5 s with a 3 s overtone, its phase moved by the
//      place (two noises of 45 and 90 m) and by o (a tree's own).
// Both run smoothly in time and place: nothing random from frame to frame.
const WIND_GLSL = `
    vec2 psWind(vec2 p, float o){
      float a = dot(p, uWD);
      float g = 0.5 + 0.5 * sin(uT * 0.45 - a * 0.09 + nA(p * 0.013) * 2.0);
      float s = sin(uT * 1.2 - a * 0.05 + nA(p * 0.07 + vec2(3.0, 1.0)) * 3.0 + o) * 0.75 + sin(uT * 2.1 + nA(p * 0.11 + vec2(-2.0, 5.0)) * 5.0 + o * 1.7) * 0.25;
      return vec2(g, s);
    }`;
// The same breeze on one noise instead of three (Ultra low and Trash): the
// gusts as above, the sway's phase moved only by the place along the wind and
// by o (a tree's own), not by the two noises across it. As smooth in time and
// place.
const WIND_LITE = `
    vec2 psWind(vec2 p, float o){
      float a = dot(p, uWD), b = dot(p, vec2(-uWD.y, uWD.x));
      float g = 0.5 + 0.5 * sin(uT * 0.45 - a * 0.09 + nA(p * 0.013) * 2.0);
      float s = sin(uT * 1.2 - a * 0.05 + b * 0.031 + o) * 0.75 + sin(uT * 2.1 + b * 0.047 + o * 1.7) * 0.25;
      return vec2(g, s);
    }`;
// A tree of a look with wind (the coast's cypresses and olives; their far
// shapes too, so nothing jumps where they switch). It leans with the breeze,
// bending more the higher up (the foot of the trunk stays put):
// k.lean + k.sway * the sway [rad] at full strength, times 0.45..1 with the
// gusts, the bend reaching full at k.h0 metres over the foot. k.flut [m]: the
// crown's leaves also stir on their own, a little, crosswise (the olives).
// Each tree has its own phase (from where it stands). Drawn in the wind's
// world direction through the instance's turn and scale (a turn about the
// vertical and a uniform scale: transposed / s^2 is its inverse). The shadows
// stay as drawn (the default depth material): the bend is a few tens of
// centimetres at the top.
// lite: the wind on one noise (WIND_LITE: Ultra low and Trash).
function swayMat(flat, wind, k, lite) {
  const m = new THREE.MeshStandardMaterial(
      {vertexColors: true, roughness: 1, flatShading: flat});
  const f = (x) => x.toFixed(4);
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uT = AX.windT;
    sh.uniforms.uWD = {value: wind};
    sh.vertexShader =
        sh.vertexShader
            .replace(
                '#include <common>',
                '#include <common>\nuniform float uT; uniform vec2 uWD;\n' +
                    GLSL_NOISE + (lite ? WIND_LITE : WIND_GLSL))
            .replace(
                '#include <begin_vertex>',
                `#include <begin_vertex>
          #ifdef USE_INSTANCING
          {
            vec3 ip = instanceMatrix[3].xyz; float s2 = dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz);
            float hy = max(transformed.y, 0.0) * sqrt(s2), ph = fract(sin(dot(ip.xz, vec2(12.9898, 78.233))) * 43758.5453) * 6.283;
            vec2 w = psWind(ip.xz, ph);
            float a = (${f(k.lean)} + ${f(k.sway)} * w.y) * (0.45 + 0.55 * w.x);
            vec2 o = uWD * (a * hy * smoothstep(0.0, ${f(k.h0)}, hy));${
                    k.flut ?
                        `
            o += vec2(-uWD.y, uWD.x) * (${
                            f(k.flut)} * sin(uT * 3.1 + ph + dot(position, vec3(1.7, 0.9, 1.3))) * smoothstep(${
                            f(k.h0 *
                              0.6)}, ${f(k.h0)}, hy) * (0.5 + 0.5 * w.x));` :
                        ''}
            transformed += (vec3(o.x, 0.0, o.y) * mat3(instanceMatrix)) / s2;
          }
          #endif`);
  };
  m.customProgramCacheKey = () => 'ps-sway|' +
      [k.lean, k.sway, k.h0, k.flut || 0].join(',') + (flat ? '-flat' : '') +
      (lite ? '-lite' : '');
  return m;
}
// The sea of a look (def.land.sea: the coast). All in the shader on the
// clock (uT): no texture, no extra pass, no vertex moved.
//   body   Deep blue-green water (SEA_COL: dark, so it reads as sea and not
//          as a milky floor); the sky it mirrors (the environment, by the
//          water's Fresnel: little from above, nearly all at a grazing
//          angle).
//   swell  Nine trains of waves, from a long swell along the wind (uWD,
//          toward the coast) to a short chop across it ([wavelength, period,
//          direction off the shoreward line within 65 degrees, slope]: 90
//          down to 2.6 m, 12 down to 4 s). Against any lattice: the place
//          they are worked out at is warped by a slow noise (crests bend by
//          some metres), every train's phase by a noise of a few of its own
//          wavelengths (no crest runs on for long), and its strength comes
//          and goes in patches of its own size. Only their slopes, in the
//          normal; the faces toward the low sun a little lighter, those away
//          darker (from above, where the water mirrors little, that shows
//          them). Each fades out before one pixel covers a fifth to half of
//          its length along its own direction (or twice that across the
//          pixel's longer side: no thin streaks running out toward the
//          horizon); none can shimmer, and what a pixel cannot draw widens
//          the glint's lobe instead. All fade out between 900 and 1800 m.
//   haze   The sky's haze (the shared fog chunk) is laid over the water
//          BEFORE the filmic curve, as the sky itself is drawn: the haze
//          colours are scene colours (toScene); laid on after the curve, as
//          three r128 does, they come out as a saturated red stripe where the
//          far sea fills the horizon. So the far sea meets the sky in the
//          sky's own horizon tone.
//   glint  The low sun's mirror image on the waves (the sun's direction is
//          SUN, the sky's): a Beckmann lobe of the slopes' spread (the waves
//          drawn give sparkles; those too small to draw widen it into a soft
//          band far out), times the water's Fresnel, over 4 x the cosine to
//          the eye (so the path is brightest at a grazing angle, near the
//          horizon), broken into drifting patches. It takes the place of the
//          sun's own highlight on the water; laid on after the haze with
//          only 40 % of it (the sun's image shines through the haze).
//          uGlint: the sun's light (brighter after the rain). Capped, the
//          sea's colour with it, at 2.4 in the brightest channel (the hue
//          kept): bright, but no blown-out glow.
//   foam   aCoast: metres from where the drawn ground meets the water (the
//          foam strip; 999 on the open sea). A white band at the foot of the
//          cliffs that breathes in and out between 3 and 8 m on a beat of
//          8.5 s (its phase wandering along the coast), lacy at its edge,
//          with flecks drifting behind it out to some 20 m; its lace fades
//          before it is finer than a pixel, all of it from 700 to 1100 m.
//          Foam is matte (rough, no glint) and flat.
// lite (the low graphics levels, QL 0: Low, Ultra low, Trash): four of the
// trains (SEA_LITE: the long swell, a middle one, two of the chop), the
// slopes of the five left out always counted in the glint's lobe (as when
// they fade out far away), and the glint not broken into patches (their mean
// brightness): the same sea at about half the noise.

// A direction's level part (x, z), unit, as a GLSL vec2.
const v2 = (v) => {
  const l = Math.hypot(v.x, v.z);
  return 'vec2(' + (v.x / l).toFixed(4) + ',' + (v.z / l).toFixed(4) + ')';
};
const SEA_COL = C('#1f5262');
const SEA_WAVES = [
  [90, 12, 0.0, 0.06],
  [55, 10, 0.27, 0.06],
  [33, 8.5, -0.36, 0.07],
  [19, 7, 0.71, 0.07],
  [12.5, 5.6, -0.83, 0.065],
  [8.3, 4.8, 1.05, 0.055],
  [5.3, 4.2, -0.52, 0.05],
  [3.7, 4, 0.33, 0.045],
  [2.6, 4, -1.12, 0.04],
];
// The slopes' variance when no train is drawn (past 1800 m): each train's
// slope^2 / 2 times the mean of its patch factor squared
// (smoothstep(-0.7, 0.8, nA)^2 over the noise: 0.342, measured on 4 million
// points).
const SEA_UN = SEA_WAVES.reduce((u, w) => u + w[3] * w[3] * 0.5 * 0.342, 0);
const SEA_LITE = [0, 2, 4, 6];  // lite: the trains drawn
function seaMat(env, wind, glint, lite) {
  const m = new THREE.MeshStandardMaterial({
    color: SEA_COL,
    roughness: 0.22,
    metalness: 0,
    envMap: env,
    envMapIntensity: 1,
  });
  const TAU = Math.PI * 2;
  const F = (x, n) => x.toFixed(n || 4);
  // lite: the variance of the trains left out (counted as SEA_UN is).
  const UN0 = lite ?
      SEA_WAVES.reduce(
          (u, w, i) => SEA_LITE.includes(i) ? u : u + w[3] * w[3] * 0.5 * 0.342,
          0) :
      0;
  const WV =
      SEA_WAVES
          .map(
              ([L, T, an, A], i) => lite && !SEA_LITE.includes(i) ?
                  '' :
                  `
            { vec2 d = uWD * ${F(Math.cos(an))} + vec2(-uWD.y, uWD.x) * ${
                      F(Math.sin(an))};
              float f = fd * (1.0 - smoothstep(0.2, 0.5, max(max(abs(dot(psDx, d)), abs(dot(psDy, d))), 0.5 * psFw) / ${
                      F(L, 1)}));
              float a = ${F(A, 3)} * smoothstep(-0.7, 0.8, nA(p * ${
                      F(1.2 / (L + 12),
                        5)} + vec2(${F(i * 3.7 + 1.1, 1)}, ${F(-i * 2.9, 1)})));
              float ph = dot(d, q) * ${F(TAU / L, 5)} - uT * ${
                      F(TAU / T, 5)} + nA(p * ${F(0.5 / L + 0.004, 5)} + vec2(${
                      F(i * 1.7, 1)}, ${F(-i * 2.3, 1)})) * 2.6;
              sl += d * (a * f * cos(ph)); un += a * a * 0.5 * (1.0 - f); }`)
          .join('');
  m.onBeforeCompile = (sh) => {
    Object.assign(
        sh.uniforms,
        {uT: AX.windT, uWD: {value: wind}, uGlint: {value: glint}});
    sh.vertexShader =
        sh.vertexShader
            .replace(
                '#include <common>',
                '#include <common>\nattribute float aCoast; varying float vCoast; varying vec3 vSW;')
            .replace(
                '#include <begin_vertex>',
                '#include <begin_vertex>\nvCoast = aCoast; vSW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader =
        sh.fragmentShader
            .replace(
                '#include <common>',
                '#include <common>\nuniform float uT; uniform vec2 uWD; uniform vec3 uGlint; varying float vCoast; varying vec3 vSW;\n' +
                    GLSL_NOISE)
            .replace(
                '#include <color_fragment>',
                `#include <color_fragment>
          // (the derivatives outside any branch: they need all pixels)
          vec2 psDx = dFdx(vSW.xz), psDy = dFdy(vSW.xz);
          float psD = distance(vSW, cameraPosition), psFw = max(length(psDx), length(psDy)), psUn = 0.0, psFoam = 0.0;
          vec3 psN = vec3(0.0, 1.0, 0.0);
          // (past 1800 m every train is faded out: none is worked out there, and the slopes too small to draw are their mean,
          // SEA_UN, eased in from 1500 m so there is no edge)
          psUn = ${F(SEA_UN, 6)};
          if (psD < 1800.0) {
            vec2 p = vSW.xz, q = p + vec2(nA(p * 0.017 + vec2(3.0, 7.0)), nA(p * 0.019 + vec2(-5.0, 2.0))) * 7.0, sl = vec2(0.0);
            float un = ${
                    lite ?
                        F(UN0, 6) :
                        '0.0'}, fd = 1.0 - smoothstep(900.0, 1800.0, psD);${WV}
            psN = normalize(vec3(-sl.x, 1.0, -sl.y)); psUn = mix(un, psUn, smoothstep(1500.0, 1800.0, psD));
          }
          if (vCoast < 60.0) {
            vec2 p = vSW.xz;
            float sg = 0.5 + 0.5 * sin(uT * 0.74 + nA(p * 0.012 + vec2(2.0, -3.0)) * 4.0), edge = 3.0 + 5.0 * sg;
            float lc = nA(p * 0.6 + vec2(uT * 0.09, -uT * 0.07)) * 0.55 + nA(p * 1.7 + vec2(-uT * 0.12, uT * 0.1)) * 0.45;
            lc *= 1.0 - smoothstep(0.3, 0.8, psFw);
            float band = 1.0 - smoothstep(edge * 0.45, edge, vCoast + lc * 1.6);
            float trail = (1.0 - smoothstep(edge, edge + 14.0, vCoast)) * smoothstep(0.45, 0.85, lc + 0.2 * sg) * 0.5;
            psFoam = clamp(max(band, trail), 0.0, 1.0) * (0.8 + 0.2 * sg) * (1.0 - smoothstep(700.0, 1100.0, psD));
          }
          diffuseColor.rgb = mix(diffuseColor.rgb, ${v3(SURF_COL)}, psFoam);
          psN = normalize(mix(psN, vec3(0.0, 1.0, 0.0), psFoam));`)
            .replace(
                '#include <roughnessmap_fragment>',
                '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 1.0, psFoam);')
            .replace(
                '#include <normal_fragment_maps>',
                '#include <normal_fragment_maps>\nnormal = normalize((viewMatrix * vec4(psN, 0.0)).xyz);')
            .replace(
                '#include <lights_fragment_end>',
                '#include <lights_fragment_end>\nreflectedLight.directSpecular = vec3(0.0);      // (the sun on the water: the glint below)')
            // The haze: laid on before the curve, below.
            .replace('#include <fog_fragment>', '')
            .replace(
                '#include <tonemapping_fragment>',
                `{
            gl_FragColor.rgb *= 1.0 + 0.6 * dot(psN.xz, ${
                    v2(SUN)});      // (the swell's faces toward the sun lighter)
            float psHz = 0.0;
            #ifdef USE_FOG
            #include <fog_fragment>
            if (${HAZE_ON}) { ${HAZE_F} psHz = clamp(hzF, 0.0, ${
                    HAZE_CAP}); }      // (the very haze the chunk above laid on)
            #endif
            vec3 V = normalize(cameraPosition - vSW), L = ${
                    SUNV}, H = normalize(V + L);
            float nh = max(dot(psN, H), 0.05), nh2 = nh * nh, m2 = 0.0012 + 2.0 * psUn;
            float D = exp(-(1.0 - nh2) / (nh2 * m2)) / (3.14159 * m2 * nh2 * nh2);
            float fr = 0.02 + 0.98 * pow(1.0 - clamp(dot(V, H), 0.0, 1.0), 5.0);
            // (broken into patches drifting with the swell; each noise flattens out before a pixel covers a fifth of its size)
            float br = 0.35 + 0.65 * smoothstep(-0.3, 0.7, 0.0);      // (where a pixel covers 28 m or more both noises are flat: exactly this)
            ${
                    lite ?
                        '// (lite: no patches)' :
                        `if (psFw < 28.0) br = 0.35 + 0.65 * smoothstep(-0.3, 0.7, nA(vSW.xz * 0.045 + uWD * uT * 0.3) * 0.6 * (1.0 - smoothstep(10.0, 28.0, psFw)) + nA(vSW.xz * 0.11 - uWD * uT * 0.5 + vec2(4.0, 1.0)) * 0.4 * (1.0 - smoothstep(4.0, 11.0, psFw)));`}
            gl_FragColor.rgb += uGlint * (max(dot(psN, L), 0.0) * fr * D / (4.0 * max(dot(psN, V), 0.03) * max(dot(psN, L), 0.05)) * br * (1.0 - psFoam) * (1.0 - 0.6 * psHz));
            float gm = max(gl_FragColor.r, max(gl_FragColor.g, gl_FragColor.b)); gl_FragColor.rgb *= min(1.0, 2.4 / max(gm, 1e-4));
          }
          #include <tonemapping_fragment>`);
  };
  m.customProgramCacheKey = () => 'ps-sea2' + (lite ? '-lite' : '');
  return m;
}

// ------------------------------------------------------------------ geometry
function tuftGeometry() {
  const pos = [];
  const nor = [];
  const tt = [];
  const idx = [];
  let base = 0;
  const blades = [
    [0, 0, 1.0, 0],
    [0.06, 0.03, 0.82, 2.1],
    [-0.05, 0.05, 0.9, 4.0],
    [0.02, -0.06, 0.72, 5.3],
    [-0.03, -0.02, 0.6, 1.1],
  ];
  for (const [ox, oz, hh, rot] of blades) {
    const c = Math.cos(rot);
    const sn = Math.sin(rot);
    const seg = 3;
    for (let k = 0; k <= seg; k++) {
      const t = k / seg;
      const w = (1 - t) * 0.04 + 0.004;
      const lean = t * t * 0.32 * hh;
      const y = t * hh;
      const at = (x) =>
          [ox + x * c + lean * Math.cos(rot + 1.3), y,
           oz + x * sn + lean * Math.sin(rot + 1.3)];
      if (k < seg) {
        pos.push(...at(-w), ...at(w));
        nor.push(0, 1, 0, 0, 1, 0);
        tt.push(t, t);
      } else {
        pos.push(...at(0));
        nor.push(0, 1, 0);
        tt.push(t);
      }
    }
    for (let k = 0; k < seg - 1; k++) {
      const a = base + k * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    const a = base + (seg - 1) * 2;
    idx.push(a, a + 1, a + 2);
    base += seg * 2 + 1;
  }
  const g = new THREE.BufferGeometry();
  g.setIndex(idx);
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aT', new THREE.Float32BufferAttribute(tt, 1));
  return g;
}
function pineGeometry(rng, h, r0, tiers, n, tcFix) {
  const pos = [];
  const col = [];
  const dark = P.trunk;
  const tc = tcFix || P.pine[Math.floor(rng() * P.pine.length)];
  const base = new THREE.Color();
  const tri = (a, b, c, cl) => {
    pos.push(...a, ...b, ...c);
    for (let k = 0; k < 3; k++) {
      col.push(cl.r, cl.g, cl.b);
    }
  };
  const tr = h * 0.02 + 0.08;
  for (let s = 0; s < 5; s++) {
    const a0 = (s / 5) * 6.283;
    const a1 = ((s + 1) / 5) * 6.283;
    const p0 = [Math.cos(a0) * tr, -0.8, Math.sin(a0) * tr];
    const p1 = [Math.cos(a1) * tr, -0.8, Math.sin(a1) * tr];
    const q0 = [Math.cos(a0) * tr * 0.5, h * 0.45, Math.sin(a0) * tr * 0.5];
    const q1 = [Math.cos(a1) * tr * 0.5, h * 0.45, Math.sin(a1) * tr * 0.5];
    tri(p0, q0, p1, dark);
    tri(p1, q0, q1, dark);
  }
  for (let k = 0; k < tiers; k++) {
    const f = k / tiers;
    const y0 = h * (0.18 + f * 0.72);
    const y1 = y0 + h * (0.24 - f * 0.07) * (7 / tiers) ** 0.5;
    const rr = r0 * (1 - f * 0.8) * (0.85 + rng() * 0.3);
    base.copy(tc).multiplyScalar(0.78 + f * 0.4);
    const rim = [];
    const jag = [];
    for (let s = 0; s < n; s++) {
      const a = (s / n) * 6.283 + k * 0.5 + rng() * 0.3;
      const r2 = rr * (0.8 + rng() * 0.35);
      rim.push(
          [Math.cos(a) * r2, y0 - r2 * 0.18 - rng() * 0.15, Math.sin(a) * r2]);
      jag.push(0);
    }
    const tip = [(rng() - 0.5) * 0.15, y1, (rng() - 0.5) * 0.15];
    for (let s = 0; s < n; s++) {
      const p = rim[s];
      const q = rim[(s + 1) % n];
      tri(p, tip, q, base);
      tri(q, [0, y0 + 0.2, 0], p, base.clone().multiplyScalar(0.55));
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  g.userData.pine = {h, r0, tc};
  return g;
}
// A deciduous tree as Art of Rally draws them: a slim trunk and a crown of
// soft, rounded clumps.
function leafTreeGeometry(rng, h, pal) {
  const parts = [];
  const tmp = new THREE.Color();
  const trunk = new THREE.CylinderGeometry(
      h * 0.018 + 0.04, h * 0.03 + 0.08, h * 0.72 + 0.8, 6, 1);
  trunk.translate(0, (h * 0.72 + 0.8) / 2 - 0.8, 0);
  const tc = new Float32Array(trunk.attributes.position.count * 3);
  for (let k = 0; k < tc.length; k += 3) {
    tc[k] = P.trunk.r;
    tc[k + 1] = P.trunk.g;
    tc[k + 2] = P.trunk.b;
  }
  trunk.setAttribute('color', new THREE.BufferAttribute(tc, 3));
  parts.push(trunk.index ? trunk.toNonIndexed() : trunk);
  const R0 = h * 0.3;
  const cy = h * 0.66;
  const base = pal[Math.floor(rng() * pal.length)];
  const blobs = [[0, cy, 0, R0]];
  const nb = 5 + Math.floor(rng() * 3);
  for (let k = 0; k < nb; k++) {
    const a = (k / nb) * 6.283 + rng() * 0.6;
    const rr = R0 * (0.55 + rng() * 0.3);
    const d = R0 * (0.55 + rng() * 0.35);
    blobs.push(
        [Math.cos(a) * d, cy + (rng() - 0.35) * R0 * 0.9, Math.sin(a) * d, rr]);
  }
  blobs.push([
    (rng() - 0.5) * R0 * 0.4,
    cy + R0 * 0.75,
    (rng() - 0.5) * R0 * 0.4,
    R0 * 0.6,
  ]);
  blobs.forEach(([bx, by, bz, r], bi) => {
    const g = new THREE.IcosahedronGeometry(1, 1);
    const p = g.attributes.position;
    const o = rng() * 50;
    for (let k = 0; k < p.count; k++) {
      const x = p.getX(k);
      const y = p.getY(k);
      const z = p.getZ(k);
      const f = 1 + 0.16 * nA(x * 2.3 + o, z * 2.3 + y * 1.7);
      p.setXYZ(k, bx + x * r * f, by + y * r * f * 0.86, bz + z * r * f);
    }
    g.computeVertexNormals();
    const ng = g.index ? g.toNonIndexed() : g;
    const q = ng.attributes.position;
    const c = new Float32Array(q.count * 3);
    const bc =
        tmp.copy(pal[Math.floor(rng() * pal.length)]).lerp(base, 0.5).clone();
    for (let k = 0; k < q.count; k++) {
      const ly = (q.getY(k) - (cy - R0)) / (R0 * 2.2);
      const out = Math.hypot(q.getX(k), q.getZ(k)) / (R0 * 1.4);
      const sh = clamp(0.62 + 0.42 * ly + 0.12 * out, 0.5, 1.12) *
          (0.95 + 0.1 * rng());
      c[k * 3] = bc.r * sh;
      c[k * 3 + 1] = bc.g * sh;
      c[k * 3 + 2] = bc.b * sh;
    }
    ng.setAttribute('color', new THREE.BufferAttribute(c, 3));
    if (ng.attributes.uv) ng.deleteAttribute('uv');
    parts.push(ng);
  });
  let n = 0;
  for (const g of parts) {
    n += g.attributes.position.count;
  }
  const pos = new Float32Array(n * 3);
  const nor = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  let o = 0;
  for (const g of parts) {
    pos.set(g.attributes.position.array, o * 3);
    nor.set(g.attributes.normal.array, o * 3);
    col.set(g.attributes.color.array, o * 3);
    o += g.attributes.position.count;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
function rockGeometry(rng) {
  const g = new THREE.IcosahedronGeometry(1, 2);
  const p = g.attributes.position;
  const o = rng() * 100;
  for (let k = 0; k < p.count; k++) {
    const x = p.getX(k);
    const y = p.getY(k);
    const z = p.getZ(k);
    const s = 1 + 0.22 * nA(x * 2.1 + o, z * 2.1 - o) +
        0.12 * nA(y * 3.3 + o, x * 2.7);
    p.setXYZ(k, x * s * 1.25, y * s * 0.72, z * s);
  }
  g.computeVertexNormals();
  return g;
}
// One leaf: a small kite folded along its rib, about 17 cm long.
function leafGeometry() {
  const g = new THREE.BufferGeometry();
  const L = 0.17;
  g.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(
          [
            0,
            0,
            0.5 * L,
            0.3 * L,
            0.07 * L,
            0,
            0,
            0,
            -0.5 * L,
            -0.3 * L,
            0.07 * L,
            0,
          ],
          3));
  g.setAttribute(
      'normal',
      new THREE.Float32BufferAttribute(
          [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}
const LEAF_FRAG = (fs) => MATTE(fs).replace(
    '#include <normal_fragment_begin>',
    THREE.ShaderChunk.normal_fragment_begin.replace(
        /normal = normal \* faceDirection;/g, ''));
// Leaves in the air. Each one belongs to a tree for good: it lets go in the
// crown, flutters down with the wind, lies for a moment and shrinks away;
// then the same leaf starts again. All of it runs on the clock in the vertex
// shader (no per-frame work), and nothing about it depends on the camera
// distance.
function fallingLeafMat() {
  const m = new THREE.MeshStandardMaterial(
      {roughness: 1, metalness: 0, side: THREE.DoubleSide});
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uT = AX.windT;
    sh.vertexShader =
        sh.vertexShader
            .replace(
                '#include <common>',
                '#include <common>\nattribute vec3 aA; attribute vec3 aB; attribute vec4 aP; attribute vec3 aC; uniform float uT; varying vec3 vLC;')
            .replace(
                '#include <beginnormal_vertex>',
                'vec3 objectNormal = vec3(0.0, 1.0, 0.0);')
            .replace(
                '#include <begin_vertex>',
                `float lt = fract(uT / aP.y + aP.x), fall = smoothstep(0.0, 0.86, lt), air = 1.0 - smoothstep(0.8, 0.86, lt);
          vec3 lc = mix(aA, aB, fall);
          lc.x += sin(lt * 21.0 + aP.w * 6.3) * aP.z * air; lc.z += cos(lt * 16.0 + aP.w * 4.1) * aP.z * air; lc.y += sin(lt * 34.0 + aP.w * 9.0) * 0.07 * air;
          float a1 = (lt * 31.0 * (0.5 + aP.w) + aP.w * 20.0) * air, a2 = lt * 19.0 * air + aP.w * 40.0;
          vec3 lq = position * (2.3 * smoothstep(0.0, 0.04, lt) * (1.0 - smoothstep(0.93, 1.0, lt)));      // drawn large, like everything small in this style; one size at every distance
          lq = vec3(lq.x, lq.y * cos(a1) - lq.z * sin(a1), lq.y * sin(a1) + lq.z * cos(a1));
          lq = vec3(lq.x * cos(a2) + lq.z * sin(a2), lq.y, -lq.x * sin(a2) + lq.z * cos(a2));
          vec3 transformed = lc + lq; vLC = aC;`);
    sh.fragmentShader =
        LEAF_FRAG(sh.fragmentShader)
            .replace(
                '#include <common>', '#include <common>\nvarying vec3 vLC;')
            .replace(
                '#include <color_fragment>',
                '#include <color_fragment>\ndiffuseColor.rgb *= vLC;');
  };
  m.customProgramCacheKey = () => 'ps-leaf-fall';
  return m;
}
// Leaves on the ground and leaves whirled up by a bike: plain instances, one
// fixed size at every distance.
function lyingLeafMat() {
  // The polygon offset: a leaf lies on the road, never half in it.
  const m = new THREE.MeshStandardMaterial({
    roughness: 1,
    metalness: 0,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -5,
    polygonOffsetUnits: -5,
  });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace(
        '#include <beginnormal_vertex>',
        'vec3 objectNormal = vec3(0.0, 1.0, 0.0);');
    sh.fragmentShader = LEAF_FRAG(sh.fragmentShader);
  };
  m.customProgramCacheKey = () => 'ps-leaf-lie';
  return m;
}
// A geometry that shares another's buffers but carries its own bounds (for
// frustum-culled instanced chunks).
function shareGeo(geo, cx, cy, cz, r) {
  const g = new THREE.BufferGeometry();
  for (const k in geo.attributes) {
    g.setAttribute(k, geo.attributes[k]);
  }
  if (geo.index) g.setIndex(geo.index);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, cy, cz), r);
  return g;
}

// ---------------------------------------------------------- looks (def.look)
// Looks (def.look): one circuit's landscape in the same style. Only the land
// changes (palette, what grows, the landmarks); sky, light, haze, road and
// kerbs are those of every track. A circuit without def.look gets the forest
// exactly as before (the shader, the trees, the leaves).

// A cypress, h metres high in colour tc: one narrow faceted spindle on a
// short trunk, widest a third of the way up, drawn to a point. n sides; far:
// fewer rings.
function cypressGeometry(rng, h, n, tc, far) {
  const pos = [];
  const col = [];
  const R = h * (0.085 + rng() * 0.02);
  const base = new THREE.Color();
  const dark = P.trunk;
  const tri = (a, b, c, cl) => {
    pos.push(...a, ...b, ...c);
    for (let k = 0; k < 3; k++) {
      col.push(cl.r, cl.g, cl.b);
    }
  };
  const tr = 0.14 + h * 0.008;
  for (let s = 0; s < 5; s++) {
    const a0 = (s / 5) * 6.283;
    const a1 = ((s + 1) / 5) * 6.283;
    const p0 = [Math.cos(a0) * tr, -0.8, Math.sin(a0) * tr];
    const p1 = [Math.cos(a1) * tr, -0.8, Math.sin(a1) * tr];
    const q0 = [Math.cos(a0) * tr * 0.7, h * 0.12, Math.sin(a0) * tr * 0.7];
    const q1 = [Math.cos(a1) * tr * 0.7, h * 0.12, Math.sin(a1) * tr * 0.7];
    tri(p0, q0, p1, dark);
    tri(p1, q0, q1, dark);
  }
  const PROF = far ? [[0.07, 0.7], [0.32, 1.0], [0.66, 0.6]] : [
    [0.05, 0.6],
    [0.15, 0.93],
    [0.33, 1.0],
    [0.52, 0.86],
    [0.71, 0.6],
    [0.87, 0.3],
  ];
  const rings = PROF.map(([fy, fr], k) => {
    const r = [];
    for (let s = 0; s < n; s++) {
      const a = (s / n) * 6.283 + k * 0.45 + rng() * 0.25;
      const rr = R * fr * (0.88 + rng() * 0.22);
      r.push(
          [Math.cos(a) * rr, h * fy + (rng() - 0.5) * 0.2, Math.sin(a) * rr]);
    }
    return r;
  });
  const tip = [(rng() - 0.5) * 0.12, h, (rng() - 0.5) * 0.12];
  const shade = (f) =>
      base.copy(tc).multiplyScalar((0.68 + 0.46 * f) * (0.93 + 0.14 * rng()));
  // The underside.
  for (let s = 0; s < n; s++) {
    tri(rings[0][(s + 1) % n], [0, h * 0.03, 0], rings[0][s],
        base.copy(tc).multiplyScalar(0.45));
  }
  for (let k = 0; k < rings.length; k++) {
    for (let s = 0; s < n; s++) {
      const a = rings[k][s];
      const a1 = rings[k][(s + 1) % n];
      const f = PROF[k][0];
      if (k === rings.length - 1) {
        tri(a, tip, a1, shade(f));
        continue;
      }
      const b = rings[k + 1][s];
      const b1 = rings[k + 1][(s + 1) % n];
      const cl = shade(f).clone();
      tri(a, b, a1, cl);
      tri(a1, b, b1, cl);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  g.userData.cypress = {h, tc};
  return g;
}
// A leafy crown over blobs [x, y, z, r]: a dark core in each blob, and small
// bent leaf sprays all over it, each lit as the round crown is where it sits
// (so the crown reads as one soft body, not as facets). n: sprays in all;
// size: a spray's length [m]; keep: only each keep-th spray is drawn, larger
// (the far version: the same sprays at the same places). Fills pos, nor, col.
function leafyInto(out, rng, blobs, n, size, pal, keep, bloom) {
  const c = new THREE.Color();
  const v = new THREE.Vector3();
  const u = new THREE.Vector3();
  const w = new THREE.Vector3();
  const o = new THREE.Vector3();
  const cn = new THREE.Vector3();
  let y0 = 1e9;
  let y1 = -1e9;
  let area = 0;
  let mx = 0;
  let mz = 0;
  let my = 0;
  for (const [x, y, z, r] of blobs) {
    y0 = Math.min(y0, y - r * 0.8);
    y1 = Math.max(y1, y + r * 0.8);
    area += r * r;
    mx += x * r * r;
    my += y * r * r;
    mz += z * r * r;
  }
  mx /= area;
  my /= area;
  mz /= area;
  const put = (p, nn, k) => {
    out.pos.push(p.x, p.y, p.z);
    out.nor.push(nn.x, nn.y, nn.z);
    out.col.push(c.r * k, c.g * k, c.b * k);
  };
  const core = new THREE.IcosahedronGeometry(1, keep > 1 ? 0 : 1);
  const hash1 = (a) => {
    const q = Math.sin(a * 91.7) * 43758.5453;
    return q - Math.floor(q);
  };
  const cp = (core.index ? core.toNonIndexed() : core).attributes.position;
  const base = pal[Math.floor(rng() * pal.length)];
  for (const [bx, by, bz, r] of blobs) {
    const s0 = rng() * 50;
    c.copy(base);
    let kf = 1;
    for (let k = 0; k < cp.count; k++) {
      v.fromBufferAttribute(cp, k);
      // Each face its own shade, as leaves deeper in.
      if (k % 3 === 0) kf = 0.72 + 0.56 * hash1(s0 + k);
      const f = r * (0.78 + 0.12 * nA(v.x * 2.9 + s0, v.z * 2.9 + v.y * 2.1));
      cn.copy(v);
      o.set(bx + v.x * f, by + v.y * f * 0.82, bz + v.z * f);
      put(o, cn, (0.36 + 0.3 * (o.y - y0) / (y1 - y0)) * kf);
    }
  }
  for (const [bx, by, bz, r] of blobs) {
    const m = Math.round(n * r * r / area);
    const tone = pal[Math.floor(rng() * pal.length)];
    for (let k = 0; k < m; k++) {
      // Evenly over the ball, a little ragged in depth.
      const h = 1 - 2 * (k + 0.5) / m;
      const a = k * 2.39996 + rng() * 0.7;
      const q = Math.sqrt(1 - h * h);
      v.set(Math.cos(a) * q, h, Math.sin(a) * q);
      const d = r * (0.8 + 0.3 * rng());
      const t1 = rng() * 6.283;
      const t2 = (rng() - 0.35) * 1.1;
      const sz = size * (0.7 + 0.6 * rng()) * (keep > 1 ? 1.55 : 1);
      const kc = 0.86 + 0.28 * rng();
      const mix = rng();
      const fl = bloom && rng() < bloom.share && h > -0.2;
      if (keep > 1 && k % keep) continue;
      o.set(bx + v.x * d, by + v.y * d * 0.82, bz + v.z * d);
      // Inside another blob: never seen.
      let hid = false;
      for (const [x, y, z, R] of blobs) {
        if (x === bx && y === by && z === bz) continue;
        if (Math.hypot(o.x - x, (o.y - y) / 0.82, o.z - z) < R * 0.8) {
          hid = true;
          break;
        }
      }
      if (hid) continue;
      // The normal: mostly the whole crown's, partly the blob's own.
      cn.set(o.x - mx, (o.y - my) * 1.2, o.z - mz).normalize();
      cn.multiplyScalar(0.45).addScaledVector(v, 0.55);
      cn.y += 0.12;
      cn.normalize();
      // Two directions in the crown's skin; the spray's tip stands off it.
      u.set(-v.z, 0, v.x);
      if (u.lengthSq() < 1e-4) u.set(1, 0, 0);
      u.normalize();
      w.crossVectors(v, u);
      const cu = Math.cos(t1);
      const su = Math.sin(t1);
      const ax = u.clone().multiplyScalar(cu).addScaledVector(w, su);
      const bi = u.clone().multiplyScalar(-su).addScaledVector(w, cu);
      ax.addScaledVector(v, t2).normalize();
      const f = clamp(0.62 + 0.5 * (o.y - y0) / (y1 - y0), 0.5, 1.14) * kc;
      if (fl) {
        c.copy(bloom.col);
      } else {
        c.copy(base).lerp(tone, 0.5).lerp(
            pal[Math.floor(mix * pal.length)], 0.4);
      }
      if (keep > 1) {
        // Far off: a kite.
        const K = [[0, 0], [0.45, -0.3], [1, 0], [0.45, 0.3]].map(
            ([l, b]) => o.clone()
                            .addScaledVector(ax, (l - 0.5) * sz)
                            .addScaledVector(bi, b * sz));
        for (const i of [0, 1, 2, 0, 2, 3]) {
          put(K[i], cn, f);
        }
        continue;
      }
      // Six corners: a pointed oval, folded a little along its middle.
      const P =
          [
            [0, 0, 0],
            [0.32, 0.27, 0.06],
            [0.74, 0.22, 0.05],
            [1, 0, -0.06],
            [0.7, -0.25, 0.05],
            [0.28, -0.24, 0.06],
          ]
              .map(
                  ([l, b, up]) => o.clone()
                                      .addScaledVector(ax, (l - 0.5) * sz)
                                      .addScaledVector(bi, b * sz)
                                      .addScaledVector(v, up * sz));
      for (const [i, j, l] of [[0, 5, 1], [1, 4, 2], [1, 5, 4], [2, 4, 3]]) {
        put(P[i], cn, f * 0.93);
        put(P[j], cn, f);
        put(P[l], cn, f);
      }
    }
  }
}
// A tapering limb from a to b into out (pos, nor, col), n sides.
function limbInto(out, a, b, r0, r1, n, c, k0) {
  const d = b.clone().sub(a).normalize();
  const u = new THREE.Vector3(Math.abs(d.y) > 0.9 ? 1 : 0, 0, 0);
  if (!u.x) u.set(-d.z, 0, d.x);
  u.addScaledVector(d, -u.dot(d)).normalize();
  const w = new THREE.Vector3().crossVectors(d, u);
  const at = (p, r, q) => {
    const an = q / n * 6.2832;
    const m =
        u.clone().multiplyScalar(Math.cos(an)).addScaledVector(w, Math.sin(an));
    return [p.clone().addScaledVector(m, r), m];
  };
  for (let q = 0; q < n; q++) {
    const A = at(a, r0, q);
    const B = at(a, r0, q + 1);
    const D = at(b, r1, q);
    const E = at(b, r1, q + 1);
    for (const [p, m] of [A, B, D, B, E, D]) {
      out.pos.push(p.x, p.y, p.z);
      out.nor.push(m.x, m.y, m.z);
      out.col.push(c.r * k0, c.g * k0, c.b * k0);
    }
  }
}
const geoOf = (out) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(out.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(out.nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(out.col, 3));
  return g;
};
/**
 * The hills' plants near the road: an oak h metres high (a short stout trunk
 * parting into limbs, a broad crown of several leafy clumps) or a bush (h its
 * height, broad and round down to the ground).
 * @param {string} kind 'oak' or 'bush'.
 * @param {number} seed The same seed gives the same plant near and far.
 * @param {number} h Its height [m].
 * @param {!Array<!THREE.Color>} pal Leaf colours.
 * @param {number} keep 1: all its leaves; 3: the far version, a third.
 * @param {?Object=} bloom {share, col}: some sprays are blossom.
 * @return {!THREE.BufferGeometry} The plant, its foot at the origin.
 */
function leafyGeometry(kind, seed, h, pal, keep, bloom) {
  const rng = AX.RNG(seed);
  const out = {pos: [], nor: [], col: []};
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const blobs = [];
  if (kind === 'oak') {
    const R = h * 0.3;
    const cy = h * 0.62;
    blobs.push([0, cy + R * 0.25, 0, R * 1.02]);
    const nb = 6 + Math.floor(rng() * 2);
    for (let k = 0; k < nb; k++) {
      const a = k / nb * 6.283 + rng() * 0.5;
      const d = R * (0.95 + rng() * 0.35);
      blobs.push([
        Math.cos(a) * d,
        cy + (rng() - 0.45) * R * 0.7,
        Math.sin(a) * d,
        R * (0.56 + rng() * 0.22),
      ]);
    }
    for (let k = 0; k < 3; k++) {
      const a = k / 3 * 6.283 + rng();
      blobs.push([
        Math.cos(a) * R * 0.55,
        cy + R * (0.8 + rng() * 0.25),
        Math.sin(a) * R * 0.55,
        R * (0.5 + rng() * 0.15),
      ]);
    }
    const bark = C('#5d4c3d');
    const n = keep > 1 ? 5 : 9;
    const r0 = h * 0.034;
    const fork = V((rng() - 0.5) * 0.3, h * 0.3, (rng() - 0.5) * 0.3);
    limbInto(
        out, V(0, -0.9, 0), V(0, 0.5, 0), r0 * 1.75, r0 * 1.15, n, bark, 0.8);
    limbInto(out, V(0, 0.5, 0), fork, r0 * 1.15, r0 * 0.92, n, bark, 0.95);
    for (let k = 1; k <= nb; k += keep > 1 ? 2 : 1) {
      const [x, y, z] = blobs[k];
      limbInto(
          out, fork, V(x * 0.8, y, z * 0.8), r0 * 0.55, r0 * 0.22,
          keep > 1 ? 3 : 5, bark, 0.9);
    }
    leafyInto(out, rng, blobs, 2900, h * 0.068, pal, keep, bloom);
  } else {
    const R = h * 0.62;
    blobs.push([0, h * 0.42, 0, R]);
    const nb = 5;
    for (let k = 0; k < nb; k++) {
      const a = k / nb * 6.283 + rng() * 0.7;
      const d = R * (0.75 + rng() * 0.4);
      const r = R * (0.5 + rng() * 0.25);
      blobs.push(
          [Math.cos(a) * d, r * (0.45 + rng() * 0.3), Math.sin(a) * d, r]);
    }
    leafyInto(out, rng, blobs, 1100, 0.1 + h * 0.13, pal, keep, bloom);
  }
  const g = geoOf(out);
  g.userData.leafy = {kind, seed, h, pal, bloom};
  return g;
}
// Its far version: the same plant with a third of the sprays, each larger.
function leafyFar(g) {
  const q = g.userData.leafy;
  return leafyGeometry(q.kind, q.seed, q.h, q.pal, 3, q.bloom);
}
// A far tree of the hills: a crown of three rounded clumps on a trunk.
function farCrownGeometry(rng, h, pal) {
  const out = {pos: [], nor: [], col: []};
  const g0 = new THREE.IcosahedronGeometry(1, 1);
  const p = (g0.index ? g0.toNonIndexed() : g0).attributes.position;
  const base = pal[Math.floor(rng() * pal.length)];
  const v = new THREE.Vector3();
  const a0 = rng() * 6.283;
  for (const [d, y, r] of [
           [0.1, 0.66, 0.34], [0.26, 0.54, 0.26], [-0.27, 0.56, 0.25]]) {
    const o = rng() * 40;
    for (let k = 0; k < p.count; k++) {
      v.fromBufferAttribute(p, k);
      const f = r * h * (1 + 0.16 * nA(v.x * 2.3 + o, v.z * 2.3 + v.y * 1.7));
      const sh = 0.6 + 0.4 * (v.y + 1) / 2;
      out.pos.push(
          Math.cos(a0) * d * h + v.x * f, y * h + v.y * f * 0.82,
          Math.sin(a0) * d * h + v.z * f);
      out.nor.push(v.x, v.y, v.z);
      out.col.push(base.r * sh, base.g * sh, base.b * sh);
    }
  }
  limbInto(
      out, new THREE.Vector3(0, -1.2, 0), new THREE.Vector3(0, h * 0.5, 0),
      h * 0.045, h * 0.03, 4, C('#5d4c3d'), 0.9);
  return geoOf(out);
}
// The windmill, 15 m to its cap: a white tapering tower with a dark cap and
// a gallery; (x, y, z) its foot, ry the way its sails face. The sails are a
// mesh of their own (sailsGeometry), turning at sailsAt.
function windmillInto(gb, x, y, z, ry, white, dark, wood) {
  const V2 = THREE.Vector2;
  gb.add(
      new THREE.LatheGeometry(
          [
            new V2(0, -1.5),
            new V2(3.5, -1.5),
            new V2(3.4, 0.3),
            new V2(2.2, 12.4),
            new V2(0.01, 12.4),
          ],
          12),
      M(x, y, z), white);
  gb.add(
      new THREE.CylinderGeometry(2.5, 2.5, 0.35, 12), M(x, y + 12.4, z), wood);
  gb.add(
      new THREE.SphereGeometry(2.35, 10, 5, 0, 6.283, 0, Math.PI / 2),
      M(x, y + 12.55, z, 0, 0, 0, 1, 1.15, 1), dark);
  const fx = Math.sin(ry);
  const fz = Math.cos(ry);
  gb.add(
      new THREE.CylinderGeometry(0.22, 0.28, 2.6, 7).rotateX(Math.PI / 2),
      M(x + fx * 2.7, y + 13.3, z + fz * 2.7, 0, ry, 0), wood);
  // Door and two windows on the side the sails face.
  for (const [h, w, ht, r] of [
           [1.05, 1.2, 2.2, 3.3], [5.4, 0.7, 1.0, 2.88],
           [9.0, 0.6, 0.9, 2.55]]) {
    gb.add(
        new THREE.BoxGeometry(w, ht, 0.24),
        M(x + fx * r, y + h, z + fz * r, 0, ry, 0), wood);
  }
}
// The four sails round their hub (at the origin, facing +z): a stock each, a
// lattice of bars and a pale cloth on one side of it.
function sailsGeometry(wood, cloth) {
  const gb = new GeoBuilder();
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2 + 0.35;
    const at = (u, v, w) => {
      const m = new THREE.Matrix4().makeRotationZ(a);
      return m.multiply(M(v, u, w));
    };
    gb.add(new THREE.BoxGeometry(0.2, 8.2, 0.16), at(4.1, 0, 0), wood);
    gb.add(new THREE.BoxGeometry(1.45, 6.3, 0.05), at(4.9, 0.85, 0.06), cloth);
    gb.add(new THREE.BoxGeometry(0.1, 6.4, 0.1), at(4.9, 1.6, 0), wood);
    for (let q = 0; q < 6; q++) {
      gb.add(
          new THREE.BoxGeometry(1.6, 0.09, 0.12), at(1.8 + q * 1.24, 0.82, 0),
          wood);
    }
  }
  gb.add(
      new THREE.CylinderGeometry(0.42, 0.42, 0.6, 8).rotateX(Math.PI / 2),
      M(0, 0, 0), wood);
  return gb.build();
}
// A sheep into a GeoBuilder, standing at (x, y, z) turned by ry, s its size;
// graze: its head down in the grass. One body: fleece, a woolly neck reaching
// into it, the dark head on the neck with a muzzle and two ears, a tail, and
// legs each down to the ground under it (ground(x, z)).
function sheepInto(gb, x, y, z, ry, s, graze, wool, dark, ground) {
  const m0 = M(x, y, z, 0, ry, 0, s, s, s);
  const at = (...a) => m0.clone().multiply(M(...a));
  const V = (a, b, c) => new THREE.Vector3(a, b, c);
  // The fleece: a round body with soft curls.
  const curl = (g, k) => {
    const p = g.attributes.position;
    for (let q = 0; q < p.count; q++) {
      const a = p.getX(q);
      const b = p.getY(q);
      const c = p.getZ(q);
      const f = 1 + k * nA(a * 3.6 + x, c * 3.6 + b * 2.9);
      p.setXYZ(q, a * f, b * f, c * f);
    }
    // Smooth across the faces: a ball's normals, bent by the curls.
    g.computeVertexNormals();
    const n = g.attributes.normal;
    for (let q = 0; q < p.count; q++) {
      const v = V(p.getX(q), p.getY(q), p.getZ(q)).normalize();
      const w =
          V(nA(v.x * 7 + x, v.y * 7 + v.z * 5),
            nA(v.y * 7 - x, v.z * 7 + v.x * 5),
            nA(v.z * 7 + z, v.x * 7 + v.y * 5));
      v.addScaledVector(w, 0.45).normalize();
      n.setXYZ(q, v.x, v.y, v.z);
    }
    return g;
  };
  gb.add(
      curl(new THREE.IcosahedronGeometry(1, 3), 0.07),
      at(-0.02, 0.8, 0, 0, 0, 0.03, 0.66, 0.4, 0.37), wool);
  gb.add(
      curl(new THREE.IcosahedronGeometry(1, 2), 0.08),
      at(-0.42, 0.8, 0, 0, 0, 0, 0.32, 0.36, 0.33), wool);
  // Neck and head: from the shoulders to the head's place.
  const h = graze ? V(0.98, 0.26, 0) : V(0.88, 1.2, 0);
  const n0 = V(0.44, 0.86, 0);
  const n1 = n0.clone().lerp(h, 0.8);
  const mid = n0.clone().add(n1).multiplyScalar(0.5);
  const dir = n1.clone().sub(n0);
  const an = Math.atan2(dir.y, dir.x);
  gb.add(
      curl(new THREE.IcosahedronGeometry(1, 2), 0.07),
      at(mid.x, mid.y, 0, 0, 0, an, dir.length() * 0.5 + 0.17, 0.2, 0.19),
      wool);
  // The head, nose forward and down.
  const tilt = graze ? -1.0 : -0.5;
  const H = (a, b, c, ...q) =>
      at(h.x, h.y, 0, 0, 0, tilt).multiply(M(a, b, c, ...q));
  const ball = new THREE.SphereGeometry(1, 12, 9);
  gb.add(ball, H(0.02, 0, 0, 0, 0, 0, 0.17, 0.13, 0.115), dark);
  gb.add(ball, H(0.15, -0.02, 0, 0, 0, 0, 0.13, 0.088, 0.078), dark);
  gb.add(
      curl(new THREE.IcosahedronGeometry(1, 1), 0.05),
      H(-0.08, 0.08, 0, 0, 0, 0, 0.13, 0.09, 0.12), wool);
  for (const sg of [-1, 1]) {
    gb.add(
        ball, H(-0.05, 0.05, sg * 0.16, sg * 0.5, 0, 0, 0.045, 0.028, 0.1),
        dark);
  }
  gb.add(ball, at(-0.72, 0.74, 0, 0, 0, 0.35, 0.07, 0.16, 0.07), wool);
  for (const [a, b] of [
           [0.36, 0.17], [0.32, -0.17], [-0.42, 0.17], [-0.38, -0.17]]) {
    const top = V(a, 0.66, b).applyMatrix4(m0);
    const gy = Math.min(ground(top.x, top.z) - 0.05, top.y - 0.2);
    gb.add(
        new THREE.CylinderGeometry(0.055 * s, 0.042 * s, top.y - gy, 7),
        M(top.x, (top.y + gy) / 2, top.z), dark);
  }
}
// A limestone needle: a rock standing h metres above the ground, w wide at
// its foot, narrowing to a ragged tip; its foot 2.2 m in the ground.
function needleGeometry(rng, h, w) {
  const g = new THREE.IcosahedronGeometry(1, 2);
  const p = g.attributes.position;
  const o = rng() * 100;
  const lx = (rng() - 0.5) * 0.1;
  const lz = (rng() - 0.5) * 0.1;
  for (let k = 0; k < p.count; k++) {
    const x = p.getX(k);
    const y = p.getY(k);
    const z = p.getZ(k);
    const f = (y + 1) / 2;
    const l = Math.hypot(x, z);
    const s = 1 + 0.2 * nA(x * 2.1 + o, z * 2.1 - o + y * 3.1) +
        0.12 * nA(y * 6.3 + o, x * 2.7);
    const r = l < 1e-6 ?
        0 :
        w * (1 - 0.74 * Math.pow(f, 0.85)) * s * Math.min(1, l * 3) / l;
    p.setXYZ(
        k, x * r + lx * f * h, f * (h + 2.2) - 2.2, z * r * 0.85 + lz * f * h);
  }
  g.computeVertexNormals();
  return g;
}
// A white house with a terracotta roof (w x d, walls ht high), into a
// GeoBuilder; (x, y, z) its foot, ry its turn.
function houseInto(gb, x, y, z, ry, w, d, ht, white, roof) {
  gb.add(
      new THREE.BoxGeometry(w, ht + 1.5, d),
      M(x, y + (ht - 1.5) / 2, z, 0, ry, 0), white);
  // A hip roof: the square pyramid drawn out over w x d.
  gb.add(
      new THREE.ConeGeometry(Math.SQRT2, 1.6, 4, 1).rotateY(Math.PI / 4),
      M(x, y + ht + 0.8, z, 0, ry, 0, w / 2 + 0.3, 1, d / 2 + 0.3), roof);
}
// The lighthouse, 18 m: a white tower narrowing up, a red band under its
// gallery, the lantern (its glow is a mesh of its own), a red cap.
function lighthouseInto(gb, x, y, z, white, red, grey) {
  const V2 = THREE.Vector2;
  gb.add(
      new THREE.LatheGeometry(
          [
            new V2(0, -1.5),
            new V2(2.45, -1.5),
            new V2(2.45, 0.35),
            new V2(2.1, 3.5),
            new V2(1.72, 12.6),
            new V2(1.62, 13.3),
            new V2(0.01, 13.3),
          ],
          14),
      M(x, y, z), white);
  gb.add(
      new THREE.CylinderGeometry(1.69, 1.76, 1.3, 14, 1, true),
      M(x, y + 11.5, z), red);
  gb.add(
      new THREE.CylinderGeometry(2.3, 2.3, 0.3, 14), M(x, y + 13.45, z), grey);
  for (let k = 0; k < 6; k++) {
    const a = k / 6 * 6.283;
    gb.add(
        new THREE.BoxGeometry(0.12, 2.0, 0.12),
        M(x + Math.cos(a) * 1.18, y + 14.6, z + Math.sin(a) * 1.18), grey);
  }
  gb.add(new THREE.ConeGeometry(1.5, 1.7, 14), M(x, y + 16.45, z), red);
  gb.add(
      new THREE.CylinderGeometry(0.05, 0.13, 0.7, 6), M(x, y + 17.65, z), grey);
}
// A dead tree (the canyon): a bare, weathered trunk leaning a little, forking
// into 3-5 crooked branches with a twig or two; silver-grey wood, darker at
// the foot. h metres high, its foot 0.6 m in the ground; flat-shaded prisms
// of 5 sides.
function deadTreeGeometry(rng, h) {
  const pos = [];
  const col = [];
  const V = THREE.Vector3;
  const base = C('#857a70');
  const dark = C('#5b4f46');
  const c = new THREE.Color();
  const up = new V(0, 1, 0);
  // A tapered 5-sided prism from a to b; f: how far up the tree (sets the
  // colour).
  const limb = (a, b, r0, r1, f) => {
    const d = new V().subVectors(b, a).normalize();
    const u = Math.abs(d.y) > 0.9 ? new V(1, 0, 0) : up;
    const e1 = new V().crossVectors(d, u).normalize();
    const e2 = new V().crossVectors(d, e1);
    const ring = (p, r) => [0, 1, 2, 3, 4].map((k) => {
      const t = k / 5 * 6.283;
      return p.clone()
          .addScaledVector(e1, Math.cos(t) * r)
          .addScaledVector(e2, Math.sin(t) * r);
    });
    const A = ring(a, r0);
    const B = ring(b, r1);
    c.copy(dark).lerp(base, clamp(f, 0, 1)).multiplyScalar(0.9 + rng() * 0.2);
    for (let k = 0; k < 5; k++) {
      const k1 = (k + 1) % 5;
      for (const q of [A[k], B[k], A[k1], A[k1], B[k], B[k1]]) {
        pos.push(q.x, q.y, q.z);
        col.push(c.r, c.g, c.b);
      }
    }
    // The cut end.
    for (let k = 1; k < 4; k++) {
      for (const q of [B[0], B[k], B[k + 1]]) {
        pos.push(q.x, q.y, q.z);
        col.push(c.r, c.g, c.b);
      }
    }
  };
  const r0 = 0.11 + h * 0.022;
  const top =
      new V((rng() - 0.5) * h * 0.12, h * 0.58, (rng() - 0.5) * h * 0.12);
  limb(new V(0, -0.6, 0), top, r0, r0 * 0.62, 0.2);
  const nb = 3 + Math.floor(rng() * 3);
  for (let k = 0; k < nb; k++) {
    const f = k === 0 ? 1 : 0.45 + rng() * 0.5;
    const a = new V(top.x * f, -0.6 + (top.y + 0.6) * f, top.z * f);
    const az = k / nb * 6.283 + rng() * 0.8;
    const el = 0.45 + rng() * 0.7;
    const L = h * (0.22 + rng() * 0.2);
    const b = a.clone().add(new V(
        Math.cos(az) * Math.cos(el) * L, Math.sin(el) * L,
        Math.sin(az) * Math.cos(el) * L));
    limb(a, b, r0 * 0.5, 0.035, 0.6 + f * 0.3);
    if (rng() < 0.7) {
      const b2 = b.clone().add(new V(
          Math.cos(az + 0.9) * L * 0.35, L * (0.15 + rng() * 0.25),
          Math.sin(az + 0.9) * L * 0.35));
      limb(b, b2, 0.04, 0.02, 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  g.userData.dead = {h};
  return g;
}
// The canyon's banded rock in JS (as bandGLSL): the colour at world height y,
// (x, z) for the wavering of the lines; rk the weathering. Written into out
// and returned.
const bandJS = (Q, x, y, z, rk, out) => {
  const by =
      y + nA(x * 0.011, z * 0.011) * 2.2 + nA(x * 0.05 + 3, z * 0.05 + 1) * 0.5;
  const f = by / BAND.per - Math.floor(by / BAND.per);
  out.copy(Q.band1)
      .lerp(Q.band2, smoothstep(BAND.a[0], BAND.a[1], f))
      .lerp(
          Q.bandPale,
          smoothstep(BAND.p[0], BAND.p[1], f) *
              (1 - smoothstep(BAND.p[2], BAND.p[3], f)));
  return out.multiplyScalar(0.93 + 0.04 * Math.sin(by * 2.6) + 0.06 * rk);
};
// The canyon's arch material: the terrain's banded rock (bandGLSL at the
// pixel's world height, so its layers run on from the cliffs') times the
// vertex colour (its weathering, about 0.8-1.1); flat-shaded facets, lit as
// the terrain is (no specular, as MATTE).
// Plus uBounce, the warm light the sunlit sand and rock throw back into the
// shade (the colour of lit sandstone at 0.7): a face away from the sun is a
// darker red-brown, not the grey the lavender sky alone gives so dark a rock.
// Worked out in three r128 with the violet sky's sun and sky: band2 away from
// the sun #46261f without it, #763b29 with it; in the sun #d48e5e and
// #dc9764.
function archMat(Q, wet) {
  const m = new THREE.MeshStandardMaterial(
      {roughness: 1, metalness: 0, vertexColors: true, flatShading: true});
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uBounce = {value: C('#e0a878').multiplyScalar(0.7)};
    sh.vertexShader =
        sh.vertexShader
            .replace(
                '#include <common>', '#include <common>\nvarying vec3 vRW;')
            .replace(
                '#include <begin_vertex>',
                '#include <begin_vertex>\nvRW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader =
        sh.fragmentShader
            .replace(
                '#include <common>',
                '#include <common>\nvarying vec3 vRW; uniform vec3 uBounce;\n' +
                    GLSL_NOISE + bandGLSL(Q) + (wet ? '\n' + GLSL_WET : ''))
            .replace(
                '#include <color_fragment>',
                'diffuseColor.rgb = bandC(vRW, nA(vRW.xz * 0.09)) * vColor;' +
                    (wet ? ' diffuseColor.rgb = wetC(diffuseColor.rgb, ' +
                             wetV(WET.stone) + ');' :
                           ''))
            .replace(
                '#include <lights_fragment_end>',
                '#include <lights_fragment_end>\nreflectedLight.directSpecular = vec3(0.0); reflectedLight.indirectSpecular = vec3(0.0);\nreflectedLight.indirectDiffuse += diffuseColor.rgb * uBounce;');
  };
  m.customProgramCacheKey = () => 'ps-arch' + (wet ? '-wet' : '');
  return m;
}
/**
 * Rock pieces (the canyon's towers and cairns), gathered into one flat-shaded
 * mesh. Each is a lumpy icosahedron (as rockGeometry) set on its own axes,
 * coloured by the banded rock at each corner's height.
 */
class RockSet {
  /**
   * @param {!Object} Q The look's palette (band1, band2, bandPale).
   * @param {boolean} wet Wet weather: the colours as wet stone.
   */
  constructor(Q, wet) {
    this.Q = Q;
    this.wet = wet;
    this.pos = [];
    this.col = [];
    this.n = 0;
  }
  /**
   * Adds one piece.
   * @param {function(): number} rng Random numbers for its lumps.
   * @param {number} cx Its centre, x [m].
   * @param {number} cy Its centre, y [m].
   * @param {number} cz Its centre, z [m].
   * @param {!THREE.Vector3} ex Its first half-extent, a world vector.
   * @param {!THREE.Vector3} ey Its second half-extent, a world vector.
   * @param {!THREE.Vector3} ez Its third half-extent, a world vector.
   * @param {?function(!THREE.Vector3)} clamp2 May move a corner (world)
   *     before it is coloured; null for none.
   * @param {number=} tone A factor on its colour (default 1).
   */
  add(rng, cx, cy, cz, ex, ey, ez, clamp2, tone) {
    const g = new THREE.IcosahedronGeometry(1, 2);
    const p = g.attributes.position;
    const o = rng() * 100;
    const v = new THREE.Vector3();
    const c = new THREE.Color();
    const tn = tone || 1;
    for (let k = 0; k < p.count; k++) {
      const x = p.getX(k);
      const y = p.getY(k);
      const z = p.getZ(k);
      const s = 1 + 0.2 * nA(x * 2.1 + o, z * 2.1 - o + y * 1.3) +
          0.1 * nA(y * 3.3 + o, x * 2.7);
      v.set(cx, cy, cz)
          .addScaledVector(ex, x * s)
          .addScaledVector(ey, y * s)
          .addScaledVector(ez, z * s);
      if (clamp2) clamp2(v);
      this.pos.push(v.x, v.y, v.z);
      bandJS(this.Q, v.x, v.y, v.z, nA(v.x * 0.9 + o, v.z * 0.9), c)
          .multiplyScalar(tn);
      if (this.wet) c.copy(wetJS(c, WET.stone));
      this.col.push(c.r, c.g, c.b);
    }
    g.dispose();
    this.n++;
  }
  /**
   * One flat-shaded mesh of all the pieces added.
   * @param {string} name The mesh's name.
   * @param {boolean=} cast Whether it casts shadows.
   * @return {!THREE.Mesh} The mesh.
   */
  mesh(name, cast) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    const m = new THREE.Mesh(
        g,
        new THREE.MeshStandardMaterial(
            {vertexColors: true, roughness: 1, flatShading: true}));
    m.castShadow = !!cast;
    m.receiveShadow = true;
    m.name = name;
    return m;
  }
}
const CYPRESS = ['#2a3d2b', '#30452f', '#263829'].map(C);
// The hills' bushes and oaks, and the gorse's blossom.
const BUSH = ['#46692f', '#54783a', '#637f3f', '#3f6030'].map(C);
const GORSE = {
  share: 0.3,
  col: C('#d9b02c'),
};
const OAK = ['#4c7431', '#5d8437', '#6b8c3b', '#456a2f'].map(C);
const OLIVE = ['#7f8c66', '#8b9772', '#727f5c', '#97a07f'].map(C);
// The canyon's scrub: grey-green, some of it drier.
const SCRUB_C = ['#76805f', '#8d9476', '#8b8a64'].map((h) => r4(C(h)));
// LOOKS[id], one circuit's look:
// - pal: the ground's colours in place of P's (terrainMat, the grass, the
//   rocks).
// - kinds(rng, UL): { pines, leafs }, the tree shapes in place of the pines'
// and
//   the leaf trees'.
// - farOf(g, k): a pine kind's far shape (none: no far twins).
// - trees(rng, x, z, e, sea): what grows on a 5.2 m grid point e metres past
//   the barriers, sea metres from the cliff's brow (negative inland; -1e9
//   without a sea): null, 0 a pine kind, 1 a leaf kind.
// - lines: tree lines along the road here and there.
// - walls(t, box, okAt): runs of dry stone wall (fieldWalls, dryStone).
// - leafy: plants of small leaves (leafyGeometry) in the smooth material, their
//   far versions from so many metres on.
// - farTrees: the far slopes carry far cypresses.
// - leaves: falling and lying leaves.
// - marks: the landmark at each named turn (def.turns), placed by props(ctx)
//   in _buildStyled.
// The canyon also has:
// - bands: terrainMat's banded rock.
// - scrub: { dens(x, z, e), col(x, z, out) }, the grass tufts as low bushes,
//   sparse.
// - rockGroups: groups of boulders (else 260).
// - mesaRing: the far ridges' silhouettes terraced into mesas.
const LOOKS = {
  // Capo Vento: the Mediterranean coast in the golden hour. Ochre dry grass,
  // pale limestone where it is steep, dark cypresses in clumps and in lines
  // along the road, grey-green olives on the meadows; no forest, no leaves on
  // the road. The sea below the cliffs on one side (js/track.js _seaSetup).
  // Landmarks: the lighthouse behind Il Faro, one tall cypress on the crest
  // of Il Tuffo, a limestone needle inside each of I Gemelli's two rights.
  coast: {
    id: 'coast',
    pal: {
      gDeep: C('#857a42'),
      gWarm: C('#b2954b'),
      gDry: C('#cfae68'),
      earth: C('#9b7d58'),
      forestFloor: C('#6f6639'),
      rock: C('#b0a898'),
      rockLight: C('#d2cbbc'),
    },
    trees: (rng, x, z, e, sea) => {
      // The sea's side kept open: only now and then an olive near the cliffs.
      if (sea > -45) return rng() < 0.015 ? 1 : null;
      const far = e > 110 ? 0.6 : 1;
      const cy =
          nA(x * 0.027 + 2, z * 0.027 - 5) * 0.7 + nA(x * 0.07, z * 0.07) * 0.3;
      const gr = nA(x * 0.011 - 3, z * 0.011 + 6);
      // A clump of cypresses.
      if (cy > 0.52 && rng() < 0.6 * far) return 0;
      // An olive grove, the trees loosely spaced.
      if (gr > 0.3 && rng() < 0.14 * far) return 1;
      // A lone cypress or olive on the open meadow.
      const r = rng();
      return r < 0.004 ? 0 : r < 0.013 ? 1 : null;
    },
    kinds: (rng) => ({
      pines: [9, 10.5, 12, 13].map(
          (h, k) => cypressGeometry(rng, h, 7, CYPRESS[k % 3])),
      leafs: [4.6, 5.6].map(
          (h) => leafTreeGeometry(rng, h, OLIVE).scale(1.3, 0.88, 1.3)),
    }),
    // Far: 5 sides, 3 rings.
    farOf: (g, k) => {
      const q = g.userData.cypress;
      return cypressGeometry(AX.RNG(7100 + k), q.h, 5, q.tc, true);
    },
    lines: true,
    farTrees: true,
    leaves: false,
    // The breeze off the sea (swayMat; from the sea inland): the cypresses
    // lean and sway 1-2 degrees, the olives' crowns a little more and their
    // leaves stir; the grass sways more in the gusts (grassMat). The
    // lighthouse, the needles and the rocks stand still.
    wind: {
      pine: {lean: 0.012, sway: 0.02, h0: 8},
      leaf: {lean: 0.02, sway: 0.035, h0: 3, flut: 0.04},
    },
    marks: {
      'IL FARO': 'lighthouse',
      'IL TUFFO': 'cypress',
      'I GEMELLI': 'needles',
    },
    props: (ctx) => lookMarks(ctx, LOOKS.coast.marks, 4),
  },
  // Mesa Roja: a red sandstone canyon in the golden hour. Sand and ochre
  // ground, red rock in bands wherever it is steep (the low steps by the
  // road, the gorge behind Los Buitres, the mesas far off: js/track.js
  // _landSetup), low grey-green scrub in clumps, a few dead trees, many
  // boulders; no forest anywhere, no leaves. Landmarks: the rock arch over
  // the crest of La Pared; the sandstone ridge El Salto climbs over, with a
  // rock tower on it either side of the road and a cairn at its foot; Los
  // Buitres has its gorge.
  canyon: {
    id: 'canyon',
    bands: true,
    // Albedos worked back from the colours wanted in the low sun (three r128
    // with this light and curve): the sand flat in the sun about
    // #c4a174-#dcc49c, the rock on a face half turned to the sun
    // #a35a3c-#c27a4f with the pale band #d8c3a4.
    pal: {
      gDeep: C('#9e8459'),
      gWarm: C('#ae9163'),
      gDry: C('#c4a974'),
      earth: C('#8b7250'),
      forestFloor: C('#937f5b'),
      rock: C('#5d463c'),
      rockLight: C('#664e43'),
      band1: C('#583e35'),
      band2: C('#6b4d3e'),
      bandPale: C('#858275'),
    },
    kinds: (rng) => (
        {pines: [4.6, 6, 7.4].map((h) => deadTreeGeometry(rng, h)), leafs: []}),
    // A dead tree now and then: some fifty in all.
    trees: (rng, x, z, e) => (e > 6 && rng() < 0.0016 ? 0 : null),
    scrub: {
      // Bushes to a tuft: thickest near the road, in loose patches, none past
      // 130 m.
      dens: (x, z, e) => (e < 30      ? 0.05 :
                              e < 80  ? 0.03 :
                              e < 130 ? 0.016 :
                                        0) *
          (0.25 +
           0.75 * smoothstep(-0.3, 0.5, nA(x * 0.031 + 4, z * 0.031 - 1))),
      col: (x, z, out) => {
        const f = 0.5 + 0.5 * nA(x * 0.13, z * 0.13);
        const g = 0.5 + 0.5 * nA(x * 0.021 - 6, z * 0.021 + 2);
        const a = SCRUB_C[0];
        const b = SCRUB_C[1];
        const c = SCRUB_C[2];
        for (let k = 0; k < 3; k++) {
          const v = a[k] + (b[k] - a[k]) * f;
          out[k] = v + (c[k] - v) * g * 0.5;
        }
        return out;
      },
    },
    rockGroups: 520,
    mesaRing: true,
    lines: false,
    farTrees: false,
    leaves: false,
    // Sand blown onto the road in a few places (sandDrifts, roadMat's sand).
    // Only the picture: grip and surface are the road's. wind: the way the
    // prevailing wind blows (world xz, unit: out of the low sun's quarter,
    // -x -z, toward +x +z), so the sand lies on the edge it comes over;
    // n drifts a lap, gap metres at least between them; El Salto's notch and
    // the exit of exitOf first.
    sand: {
      wind: [0.7071, 0.7071],
      seed: 7203,
      n: 8,
      gap: 150,
      exitOf: 'LOS BUITRES',
    },
    marks: {'LA PARED': 'arch', 'EL SALTO': 'cairns', 'LOS BUITRES': 'edge'},
    props: (ctx) => lookMarks(ctx, LOOKS.canyon.marks, 0),
  },
  // Kestrel Downs: open green hills in the evening sun. Meadows, cut up into
  // fields by dry stone walls, single oaks and small copses, low hills to the
  // horizon in place of the mountains (hills), no forest, no leaves on the
  // road: the view stays open over most of the lap. Landmarks: the windmill
  // straight ahead at the end of the long straight, the flock at Sheepfold.
  downs: {
    id: 'downs',
    hills: 0.24,
    pal: {
      gDeep: C('#41702b'),
      gWarm: C('#7f9c3a'),
      gDry: C('#a9a650'),
      earth: C('#76644b'),
      forestFloor: C('#46702f'),
      rock: C('#8f8b80'),
      rockLight: C('#aca79a'),
    },
    // Bushes in the pines' lists, oaks in the leaf trees'; both leafy, far
    // off with a third of the leaves (UL: that version everywhere).
    kinds: (rng, UL) => {
      const k = UL ? 3 : 1;
      return {
        pines: [
          leafyGeometry('bush', 7401, 1.7, BUSH, k),
          leafyGeometry('bush', 7402, 2.4, BUSH, k),
          leafyGeometry('bush', 7403, 1.5, BUSH, k, GORSE),
        ],
        leafs: [8.6, 10.2, 11.6].map(
            (h, q) => leafyGeometry('oak', 7410 + q, h, OAK, k)),
      };
    },
    leafy: 60,
    farKinds: (rng) => [9, 10.5, 12].map((h) => farCrownGeometry(rng, h, OAK)),
    trees: (rng, x, z, e) => {
      // A copse here and there, well back from the road; else single oaks.
      const c = nA(x * 0.0125 + 5, z * 0.0125 - 2) * 0.7 +
          nA(x * 0.05, z * 0.05) * 0.3;
      if (e > 45 && c > 0.6 && rng() < 0.42) return 1;
      if (e > 9 && rng() < 0.0042) return 1;
      // Bushes in loose groups, thicker near the road.
      const b = nA(x * 0.035 - 3, z * 0.035 + 7);
      return e > 5 && e < 120 && b > 0.35 && rng() < (e < 40 ? 0.07 : 0.035) ?
          0 :
          null;
    },
    walls: (t, box, okAt) => fieldWalls(t, box, okAt),
    lines: false,
    farTrees: false,
    leaves: false,
    rockGroups: 70,
    roof: '#6b6f78',
    marks: {'MILL LANE': 'windmill', 'SHEEPFOLD': 'sheep'},
    props: (ctx) => lookMarks(
        Object.assign({roof: LOOKS.downs.roof}, ctx), LOOKS.downs.marks, 7),
  },
};
/**
 * The dry stone walls between the fields of the hills (LOOKS.downs): the
 * field edges, a slightly bent grid of about 150 x 105 m turned out of the
 * axes, each edge between two crossings either walled or open; and walls along
 * the road in stretches, 7 m behind the barrier. Every wall runs on without a
 * gap from its first point to its last; a field wall ends at a road wall it
 * meets, or short of the rail.
 * @param {!Object} t The track.
 * @param {!Array<number>} box The fine ground's bounds [x0, x1, z0, z1].
 * @param {function(number, number, number): ?Object} okAt clearAt: the ground
 *     where something of that radius may stand, else null.
 * @return {!Array<!Array<!Array<number>>>} Runs of points [x, z], about
 *     WALL.step apart.
 */
const WALL = {
  step: 1.1,
  h: 1.0,      // to the top of the courses, over the ground at the middle
  cope: 0.24,  // the stones on edge along the top
  hw0: 0.34,   // half its width at the foot and under the cope
  hw1: 0.2,
  reach: 190,  // none further from the road
};
function fieldWalls(t, box, okAt) {
  const [x0, x1, z0, z1] = box;
  const S = WALL.step;
  const runs = [];
  const near = new Map();  // the road walls' points in 4 m cells
  const cell = (x, z) => Math.floor(x / 4) + ',' + Math.floor(z / 4);
  const meets = (x, z, d) => {
    for (let a = -1; a <= 1; a++) {
      for (let b = -1; b <= 1; b++) {
        for (const p of near.get(cell(x + a * 4, z + b * 4)) || []) {
          if (Math.hypot(p[0] - x, p[1] - z) < d) return p;
        }
      }
    }
    return null;
  };
  // Along the road, in stretches: the barrier's line 7 m out, evened out over
  // 30 m, its points spaced evenly.
  const N = t.n;
  const K = Math.round(15 / t.ds);
  for (const sd of [0, 1]) {
    const sg = sd ? 1 : -1;
    const off = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      let m = 0;
      let q = 0;
      for (let k = -K; k <= K; k++) {
        const b = t.bar[sd][t.wr(i + k)];
        m = Math.max(m, b);
        q += b;
      }
      off[i] = Math.max(q / (2 * K + 1), m - 3) + 7;
    }
    let run = [];
    const end = () => {
      if (run.length * S > 18) runs.push(run);
      run = [];
    };
    for (let i = 0; i < N; i++) {
      const x = t.px[i] + t.nx[i] * sg * off[i];
      const z = t.pz[i] + t.nz[i] * sg * off[i];
      const g = nA(i * t.ds * 0.0061 + 2.3, 1.1 + sd * 2.7) < 0.3 ?
          null :
          okAt(x, z, 1.2);
      if (!g || g.e < 4) {
        end();
        continue;
      }
      const l = run[run.length - 1];
      if (l) {
        const dx = x - l[0];
        const dz = z - l[1];
        const d = Math.hypot(dx, dz);
        // Inside a tight bend the offset line comes together or runs back.
        if (dx * t.tx[i] + dz * t.tz[i] <= 0 || d < S) continue;
        if (d > 6) {
          end();
        } else {
          for (let k = 1, m = Math.round(d / S); k < m; k++) {
            run.push([l[0] + dx * k / m, l[1] + dz * k / m]);
          }
        }
      }
      run.push([x, z]);
    }
    end();
  }
  for (const R of runs) {
    for (const p of R) {
      const k = cell(p[0], p[1]);
      (near.get(k) || near.set(k, []).get(k)).push(p);
    }
  }
  // Between the fields.
  const A = 0.42;
  const ca = Math.cos(A);
  const sa = Math.sin(A);
  const cx = (x0 + x1) / 2;
  const cz = (z0 + z1) / 2;
  const L = Math.hypot(x1 - x0, z1 - z0) / 2;
  const bend = (v, k) => 9 * Math.sin(v * 0.013 + k * 2.1);
  // dir 0: rows along u, set apart by 105 m; dir 1: along v, by 150 m.
  for (const [dir, gap, cross] of [[0, 105, 150], [1, 150, 105]]) {
    const n = Math.ceil(L / gap);
    for (let k = -n; k <= n; k++) {
      const r = AX.RNG(7300 + dir * 500 + k + n);
      const open = [];
      let run = [];
      const end = () => {
        // A stretch right beside a road wall, or a stub: none.
        const beside = run.filter(([x, z]) => meets(x, z, 3)).length;
        if (run.length * S > 14 && beside < 8) runs.push(run);
        run = [];
      };
      for (let v = -L; v < L; v += S) {
        const q = Math.floor((v + L) / cross);
        if (open[q] === undefined) open[q] = r() < 0.36;
        const w = k * gap + bend(v, k);
        const a = dir ? w : v;
        const b = dir ? v : w;
        const x = cx + a * ca - b * sa;
        const z = cz + a * sa + b * ca;
        const g =
            open[q] || x < x0 + 4 || x > x1 - 4 || z < z0 + 4 || z > z1 - 4 ?
            null :
            okAt(x, z, 1.2);
        if (!g || g.e > WALL.reach) {
          end();
          continue;
        }
        const j = meets(x, z, S * 0.7);
        // At a road wall: into it, and there it ends. Between it and the road
        // none starts.
        if (j) {
          run.push([j[0], j[1]]);
          end();
          run.push([j[0], j[1]]);
          continue;
        }
        if (g.e < 6) {
          end();
          continue;
        }
        run.push([x, z]);
      }
      end();
    }
  }
  return runs;
}
/**
 * The dry stone walls' picture and relief, drawn once: courses of flat grey
 * stones of uneven length and height, dark gaps, some lichen. 7.1 m long
 * without a seam. Its height from the top: rows of px BODY (the wall, 1.45 m
 * down from under the cope), COPE (stones on edge, for the wall seen from
 * afar) and PLAIN (one stone's face, for the cope stones near by).
 */
const DRY = {
  W: 2048,
  H: 512,
  ppm: 287,
  body: 416,
  cope: 420,
  plain: 472,
};
let DRY_TEX = null;
function dryTextures(renderer) {
  if (DRY_TEX) return DRY_TEX;
  const {W, H, ppm} = DRY;
  const len = W / ppm;
  const hsh = (a, b) => {
    const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
    return v - Math.floor(v);
  };
  const mod = (a, n) => ((a % n) + n) % n;
  const ss = (a, b, x) => {
    const q = clamp((x - a) / (b - a), 0, 1);
    return q * q * (3 - 2 * q);
  };
  const k0 = 2 * Math.PI / W;
  // Noise that closes after the picture's length.
  const wob = (x, y, f, p) =>
      Math.sin(x * k0 * f + p + Math.sin(y * 0.021 + p) * 2);
  const hgt = new Float32Array(W * H);
  const col = new Float32Array(W * H * 3);
  // Courses from the top down, thicker toward the foot.
  const rows = [];
  for (let y = 0, r = 0; y < DRY.body; r++) {
    const h = (0.06 + 0.065 * hsh(r, 4.4) + 0.045 * y / DRY.body) * ppm;
    const n = Math.round(len / (0.2 + 0.14 * hsh(r, 3.7)));
    const e = [];
    for (let i = 0; i < n; i++) {
      e.push((i + (hsh(i, r + 0.37) - 0.5) * 0.86 + hsh(r, 9.1)) * W / n);
    }
    // Which stone lies at each px: the last one that began before it.
    const at = new Uint8Array(W);
    for (let x = 0; x < W; x++) {
      let best = 1e9;
      for (let i = 0; i < n; i++) {
        const d = mod(x - e[i], W);
        if (d < best) {
          best = d;
          at[x] = i;
        }
      }
    }
    rows.push({y, h, n, e, at});
    y += h;
  }
  const G = [C('#8b8c88'), C('#777976'), C('#9a9a93'), C('#84817a')];
  const LI = C('#b3b295');
  const px = (x, y, id, edge, wide) => {
    // edge: px to the stone's border; wide: its half height.
    const o = y * W + x;
    const h1 = hsh(id, 0.3);
    const h2 = hsh(id, 7.7);
    const a = G[Math.floor(h1 * 4)];
    const grain = 0.5 * wob(x, y, 61, id) + 0.5 * wob(x, y * 3, 143, id * 2.1);
    const spk = hsh(x * 0.731 + id, y * 1.17) - 0.5;
    const body = ss(0.4, 4.2, edge);
    const dome = Math.sqrt(clamp(edge / Math.min(wide, 14), 0, 1));
    hgt[o] = body * (0.55 + 0.35 * dome + 0.18 * h2) + 0.035 * grain * body +
        0.02 * spk;
    const li = ss(0.62, 0.95, hsh(id, 5.1)) *
        ss(0.1, 0.8, wob(x, y * 2.2, 37, 1.3) + 0.5 * wob(x, y * 5, 83, 4));
    const k = (0.8 + 0.34 * h2 + 0.05 * grain + 0.1 * spk) * (0.3 + 0.7 * body);
    col[o * 3] = (a.r + (LI.r - a.r) * li * 0.7) * k;
    col[o * 3 + 1] = (a.g + (LI.g - a.g) * li * 0.7) * k;
    col[o * 3 + 2] = (a.b + (LI.b - a.b) * li * 0.7) * k;
  };
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (y < DRY.body) {
        const yw = clamp(
            y + 4 * wob(x, 0, 5, 0.6) + 1.5 * wob(x, 0, 23, 2), 0,
            DRY.body - 0.01);
        let r = 0;
        while (r + 1 < rows.length && rows[r + 1].y <= yw) {
          r++;
        }
        const R = rows[r];
        const xx = x + 3 * Math.sin(y * 0.09 + r);
        const id = R.at[Math.floor(mod(xx, W))];
        const best = mod(xx - R.e[id], W);
        const wd = mod(R.e[(id + 1) % R.n] - R.e[id], W);
        // Corners rounded: the two distances combined.
        const ex = Math.min(best, wd - best);
        const ey = Math.min(yw - R.y, R.y + R.h - yw);
        const c = 9;
        // Each stone its own gap round it, its faces not quite straight.
        const own = hsh(id, r * 3.1);
        const edge = (ex < c && ey < c ? c - Math.hypot(c - ex, c - ey) :
                                         Math.min(ex, ey)) -
            2.6 * hsh(id + 9, r * 1.9) * own + 0.9 * wob(x, y * 4, 97, id) +
            1.2;
        px(x, y, id + r * 57.3, edge, R.h / 2);
      } else if (y < DRY.plain - 6) {
        // Stones on edge, 0.16 m each.
        const n = 44;
        const f = x / W * n;
        const i = Math.floor(f);
        px(x, y, 900 + i, Math.min(f - i, i + 1 - f) * W / n, 20);
      } else {
        px(x, y, 2000 + Math.floor(x / 256), 40, 20);
      }
    }
  }
  const sr = (v) => {
    v = clamp(v, 0, 1);
    return Math.round(
        (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055) *
        255);
  };
  // Row 0 of a texture is its foot (v = 0): the picture is written upside
  // down, the relief with it.
  const A = new Uint8Array(W * H * 4);
  const B = new Uint8Array(W * H * 4);
  const DEEP = 6;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const o = y * W + x;
      const q = ((H - 1 - y) * W + x) * 4;
      A[q] = sr(col[o * 3]);
      A[q + 1] = sr(col[o * 3 + 1]);
      A[q + 2] = sr(col[o * 3 + 2]);
      A[q + 3] = 255;
      const dx = hgt[y * W + mod(x + 1, W)] - hgt[y * W + mod(x - 1, W)];
      const dy =
          hgt[Math.max(0, y - 1) * W + x] - hgt[Math.min(H - 1, y + 1) * W + x];
      const l = 1 / Math.hypot(dx * DEEP / 2, dy * DEEP / 2, 1);
      B[q] = Math.round((-dx * DEEP / 2 * l * 0.5 + 0.5) * 255);
      B[q + 1] = Math.round((-dy * DEEP / 2 * l * 0.5 + 0.5) * 255);
      B[q + 2] = Math.round((l * 0.5 + 0.5) * 255);
      B[q + 3] = 255;
    }
  }
  const tex = (data, enc) => {
    const T = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
    T.encoding = enc;
    T.wrapS = THREE.RepeatWrapping;
    T.wrapT = THREE.ClampToEdgeWrapping;
    T.generateMipmaps = true;
    T.minFilter = THREE.LinearMipmapLinearFilter;
    T.magFilter = THREE.LinearFilter;
    T.anisotropy = renderer ? renderer.capabilities.getMaxAnisotropy() : 8;
    T.needsUpdate = true;
    return T;
  };
  return (DRY_TEX = {
    map: tex(A, THREE.sRGBEncoding),
    normalMap: tex(B, THREE.LinearEncoding),
  });
}
/**
 * Draws the dry stone walls (runs of points): one body that follows the
 * ground along each run, its foot under the ground on both sides and closed at
 * both ends, with stones set on edge along its top. In pieces of about 90 m,
 * each with a far version (the stones on top only painted).
 * @param {!Object} o {runs, surf, wet, lite (no single stones), renderer,
 *     add(near, far, x, z, hd)}.
 */
function dryStone(o) {
  const {runs, surf} = o;
  const TX = dryTextures(o.renderer);
  const mat = new THREE.MeshStandardMaterial({
    map: TX.map,
    normalMap: TX.normalMap,
    vertexColors: true,
    roughness: 1,
    color: o.wet ? wetJS(C('#ffffff'), WET.stone) : C('#ffffff'),
  });
  mat.onBeforeCompile = (sh) => {
    sh.fragmentShader = MATTE(sh.fragmentShader);
  };
  mat.customProgramCacheKey = () => 'ps-dry';
  const LEN = DRY.W / DRY.ppm;
  const vOf = (m) => 1 - Math.min(m * DRY.ppm, DRY.body - 3) / DRY.H;
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const rng = AX.RNG(7777);
  const e1 = V(0, 0, 0);
  const e2 = V(0, 0, 0);
  const newOut = () => ({pos: [], nor: [], uv: [], col: []});
  // A quad a-b-c-d (seen from outside against the clock), its uvs and shades.
  const quad = (G, P, uv, sh, nn) => {
    if (!nn) {
      nn = V(0, 0, 0).crossVectors(
          e1.subVectors(P[1], P[0]), e2.subVectors(P[3], P[0]));
      nn.normalize();
    }
    for (const k of [0, 1, 2, 0, 2, 3]) {
      G.pos.push(P[k].x, P[k].y, P[k].z);
      G.nor.push(nn.x, nn.y, nn.z);
      G.uv.push(uv[k][0], uv[k][1]);
      G.col.push(sh[k], sh[k], sh[k]);
    }
  };
  const build = (G) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(G.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(G.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(G.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(G.col, 3));
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat);
    m.name = 'psDryWall';
    m.castShadow = m.receiveShadow = true;
    return m;
  };
  const PIECE = Math.round(90 / WALL.step);
  const vC0 = 1 - (DRY.plain - 8) / DRY.H;
  const vC1 = 1 - (DRY.cope + 3) / DRY.H;
  const vP0 = 1 - (DRY.H - 2) / DRY.H;
  const vP1 = 1 - (DRY.plain + 3) / DRY.H;
  for (const R of runs) {
    const n = R.length;
    // Its cross-sections: the way across, the ground at the middle and at
    // both feet, the top evened out along the run so it does not jitter.
    const at = [];
    let s = 0;
    for (let i = 0; i < n; i++) {
      const a = R[Math.max(0, i - 2)];
      const b = R[Math.min(n - 1, i + 2)];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const tx = (b[0] - a[0]) / l;
      const tz = (b[1] - a[1]) / l;
      const [x, z] = R[i];
      if (i) s += Math.hypot(x - R[i - 1][0], z - R[i - 1][1]);
      const g = surf(x, z).y;
      const gl = surf(x - tz * WALL.hw0, z + tx * WALL.hw0).y;
      const gr = surf(x + tz * WALL.hw0, z - tx * WALL.hw0).y;
      at.push({x, z, tx, tz, s, g, low: Math.min(g, gl, gr) - 0.35});
    }
    at.forEach((q, i) => {
      let m = 0;
      let k = 0;
      for (let d = -2; d <= 2; d++) {
        const c = at[i + d];
        if (!c || !at[i - d]) continue;
        m += c.g;
        k++;
      }
      q.top =
          Math.max(m / k, q.g - 0.08) + WALL.h + 0.03 * nA(q.s * 0.35, n * 0.7);
      // Toward the grass at its foot a little darker; long tones along it.
      q.sh = 1 + 0.1 * nA(q.s * 0.13, n * 1.3);
    });
    const P = (q, w, y) => V(q.x - q.tz * w, y, q.z + q.tx * w);
    for (let i0 = 0; i0 < n - 1; i0 += PIECE) {
      let i1 = Math.min(n - 1, i0 + PIECE);
      if (n - 1 - i1 < PIECE / 3) i1 = n - 1;
      const N0 = newOut();
      const F0 = newOut();
      for (let i = i0; i < i1; i++) {
        const a = at[i];
        const b = at[i + 1];
        const ua = a.s / LEN;
        const ub = b.s / LEN;
        for (const sg of [1, -1]) {
          const A = [
            P(a, sg * WALL.hw0, a.low),
            P(b, sg * WALL.hw0, b.low),
            P(b, sg * WALL.hw1, b.top),
            P(a, sg * WALL.hw1, a.top),
          ];
          const uv = [
            [ua, vOf(a.top - a.low)],
            [ub, vOf(b.top - b.low)],
            [ub, vOf(0)],
            [ua, vOf(0)],
          ];
          const sh = [0.6 * a.sh, 0.6 * b.sh, b.sh, a.sh];
          const ord = sg > 0 ? [0, 1, 2, 3] : [1, 0, 3, 2];
          for (const G of [N0, F0]) {
            quad(
                G, ord.map((k) => A[k]), ord.map((k) => uv[k]),
                ord.map((k) => sh[k]));
          }
        }
        // Under the cope, and the cope far off: a strip as high as its
        // stones, painted.
        const T = [
          P(a, WALL.hw1, a.top),
          P(b, WALL.hw1, b.top),
          P(b, -WALL.hw1, b.top),
          P(a, -WALL.hw1, a.top),
        ];
        quad(
            o.lite ? F0 : N0, T, [[ua, vP0], [ub, vP0], [ub, vP1], [ua, vP1]],
            [0.45, 0.45, 0.45, 0.45]);
        const up = WALL.cope * 0.9;
        const w = WALL.hw1 + 0.01;
        const c = [[w, 0], [w * 0.85, up], [-w * 0.85, up], [-w, 0]];
        for (let k = 0; k < 3; k++) {
          const [w0, h0] = c[k];
          const [w1, h1] = c[k + 1];
          quad(
              F0,
              [
                P(a, w0, a.top + h0),
                P(b, w0, b.top + h0),
                P(b, w1, b.top + h1),
                P(a, w1, a.top + h1),
              ],
              [[ua, vC0], [ub, vC0], [ub, vC1], [ua, vC1]],
              [a.sh, b.sh, b.sh, a.sh]);
        }
        // Near by: the stones themselves, 0.11-0.2 m thick, each a little
        // askew.
        if (!o.lite) {
          const d = b.s - a.s;
          for (let u = 0.02; u < d - 0.04;) {
            const th = Math.min(0.11 + 0.09 * rng(), d - u);
            const f = (u + th / 2) / d;
            const hh = WALL.cope * (0.72 + 0.5 * rng());
            const ww = WALL.hw1 * (0.95 + 0.25 * rng());
            const y0 = a.top + (b.top - a.top) * f - 0.05;
            const q = {
              x: a.x + (b.x - a.x) * f,
              z: a.z + (b.z - a.z) * f,
              tx: a.tx,
              tz: a.tz,
            };
            const lean = (rng() - 0.5) * 0.06;
            const pt = (al, wd, y) =>
                V(q.x + q.tx * al - q.tz * wd, y + al * (b.top - a.top) / d,
                  q.z + q.tz * al + q.tx * wd);
            const t0 = th / 2 - 0.008;
            const wo = (rng() - 0.5) * 0.04;
            const lo = [
              pt(-t0, ww, y0),
              pt(t0, ww, y0),
              pt(t0, -ww, y0),
              pt(-t0, -ww, y0),
            ];
            const hi = [
              pt(-t0 * 0.85 + lean, ww * 0.72 + wo, y0 + hh),
              pt(t0 * 0.85 + lean, ww * 0.72 + wo, y0 + hh * 0.97),
              pt(t0 * 0.85 + lean, -ww * 0.72 + wo, y0 + hh * 0.93),
              pt(-t0 * 0.85 + lean, -ww * 0.72 + wo, y0 + hh * 0.95),
            ];
            const sh = a.sh * (0.86 + 0.32 * rng());
            const u0 = rng();
            const U = (l) => [
                [u0, vP0], [u0 + l / LEN, vP0], [u0 + l / LEN, vP1], [u0, vP1]];
            const S4 = [sh * 0.8, sh * 0.8, sh, sh];
            for (let k = 0; k < 4; k++) {
              const m = (k + 1) % 4;
              quad(
                  N0, [lo[k], lo[m], hi[m], hi[k]], U(k % 2 ? 2 * ww : th), S4);
            }
            quad(N0, hi, U(th), [sh * 1.05, sh * 1.05, sh * 1.05, sh * 1.05]);
            u += th;
          }
        }
      }
      // Its two ends.
      for (const [i, sg] of [[0, -1], [n - 1, 1]]) {
        if (i < i0 || i > i1 || (i === i1 && i1 !== n - 1)) continue;
        const a = at[i];
        const yT = a.top + WALL.cope * 0.9;
        const E = [
          P(a, -sg * WALL.hw0 * -1, a.low),
          P(a, -sg * WALL.hw0, a.low),
          P(a, -sg * WALL.hw1, yT),
          P(a, sg * WALL.hw1, yT),
        ];
        const uv = [
          [0, vOf(a.top - a.low)],
          [0.68 / LEN, vOf(a.top - a.low)],
          [0.54 / LEN, vOf(0)],
          [0.14 / LEN, vOf(0)],
        ];
        for (const G of [N0, F0]) {
          quad(G, E, uv, [0.6, 0.6, 1, 1]);
        }
      }
      const near = build(o.lite ? F0 : N0);
      const bs = near.geometry.boundingSphere;
      let far = null;
      if (!o.lite) {
        far = build(F0);
        far.castShadow = false;
        far.visible = false;
      }
      o.add(near, far, bs.center.x, bs.center.z, bs.radius);
    }
  }
}
/**
 * Places a look's landmarks, each by rule at the turn def.turns names, with
 * random numbers of their own; and nHouses white houses far off on the land
 * side. Nothing inside the barrier line or on the apron: every spot is asked
 * of clearAt.
 *
 * The kinds:
 * - lighthouse: 18 m, on the headland of def.land.head (js/track.js
 *   _headSetup); else on the level cliff top (2.5-4.5 m from the brow) behind
 *   the turn's apex, on the line from the crest before it (the highest road
 *   in the 350 m before the turn) through the apex, or as little off it as
 *   the cliff allows (up to 12 degrees).
 * - cypress: one cypress of 16 m (into the cypress list, kind 3 scaled), just
 *   past the crest at the turn (the highest road within 60 m before and 40 m
 *   after its name), on the inside of the first bend after it, 3.5 m behind
 *   the barrier.
 * - needles: a limestone needle of 12-15 m inside each of the two bends of
 *   the turn (its two runs of curvature over half the strongest), 7 m behind
 *   the barrier.
 * - arch (the canyon): a rock arch across the road over the crest the turn
 *   climbs to (the first sample from its name where the road, having climbed
 *   at 8 % or more, levels to under 1.5 %). Its feet stand 2 m past the
 *   barriers either side (the widest within 8 m along); its inner face is a
 *   squarish arch (superellipse of power 4), 15 m over the road's highest
 *   point there at the middle, 9 m or more over everything inside the
 *   barriers. One solid faceted rock swept along it: a deck 5.2 m thick and
 *   7 m along the road at the crown, 11 m and 11.5 m at the feet, legs
 *   widening into the ground as buttresses; banded as the canyon's rock,
 *   no corner inside that face (moved out to it). It casts no shadow, legs
 *   included: the low sun would lay it across the road just past the blind
 *   crest, a dark band like a hole, and the legs' shadows are long bars over
 *   the same road. Seen from the chase camera all the way up: no tree within
 *   4 m of the lines from it to the arch's top.
 * - cairns (the canyon): at the lip of def.jump (or at the turn), on both
 *   sides: a rock tower of 8-10 m (a narrowing stack with a wider cap) 3 m
 *   past the barrier, and a cairn of flat stones about 2 m high 9 m before
 *   it. With def.land.ridge (js/track.js _ridgeSetup: the ridge across the
 *   crest) the towers stand on the ridge's top: the first spot from 12 m past
 *   the barrier out along its line where the top is 3 m wide either side and
 *   the ground under the foot 4 m or more over the road at the crest. And the
 *   ridge's rock (its top, cliffs and ledges, not the scree) is drawn as
 *   faceted sandstone over the ground (psRidge, ridgeRock): a mesh on a 2 m
 *   grid along and across the ridge, flat-shaded and coloured as the arch
 *   (archMat: the terrain's own bands per pixel; the top a little lighter,
 *   the cliffs darker); no shadow (it would lie across the road at the
 *   crest), and nothing grows on it.
 * - edge (the canyon): nothing placed: the gorge of def.land.edge
 *   (js/track.js) is the landmark; reported where it is.
 *
 * @param {!Object} ctx { t, sc, surf, clearAt, cover(x, z, r), natAt,
 *     inFine(x, z), K, PQ (the look's palette), dRoad(x, z) }.
 * @param {!Object<string, string>} marks { turn name: kind }.
 * @param {number} nHouses How many white houses.
 * @return {!Object} { trees, info, views }: trees [[kind, x, y, z, ry, s]];
 *     info the report; views [[x0, z0, x1, z1, w]], lines of sight no tree
 *     may stand within w metres of (the lighthouse seen from the crest).
 */
function lookMarks(ctx, marks, nHouses) {
  const {t, sc, surf, clearAt, cover, natAt, inFine, K, PQ} = ctx;
  const N = t.n;
  const r = AX.RNG(20261126);
  const info = {};
  const trees = [];
  const views = [];
  const W = (k) => t.wr(k);
  const wc = (h) => (K.wet ? wetJS(C(h), WET.stone) : C(h));
  const white = wc('#efebe2');
  const red = wc('#b0362c');
  const grey = wc('#8a8c8d');
  const roof = wc(ctx.roof || '#b5643f');
  const gb = new GeoBuilder();
  const rocks = new GeoBuilder();
  const iOf = (name) => {
    const T = (t.def.turns || []).find((q) => q[1] === name);
    return T ? W(Math.round(T[0] / t.ds)) : -1;
  };
  // The inside of the bend at sample i (0: the -n side, 1: the +n side):
  // where the road's direction turns to.
  const inside = (i) => {
    const a = W(i - 6);
    const b = W(i + 6);
    return (t.tx[b] - t.tx[a]) * t.nx[i] + (t.tz[b] - t.tz[a]) * t.nz[i] > 0 ?
        1 :
        0;
  };
  // The first clear spot for something of radius rad on side sd of sample i,
  // from d0 metres out.
  const spot = (i, sd, d0, rad) => {
    const sg = sd ? 1 : -1;
    for (let d = d0; d < d0 + 30; d += 0.5) {
      const x = t.px[i] + t.nx[i] * sg * d;
      const z = t.pz[i] + t.nz[i] * sg * d;
      const g = clearAt(x, z, rad);
      if (g) return {x, z, y: g.y};
    }
    return null;
  };
  const ground = (x, z) => (inFine(x, z) ? surf(x, z).y : natAt(x, z));
  const foot = (x, z, rr) => {
    let y = ground(x, z);
    for (let k = 0; k < 8; k++) {
      const a = k / 8 * 6.283;
      y = Math.min(y, ground(x + Math.cos(a) * rr, z + Math.sin(a) * rr));
    }
    return y;
  };
  // Where it stands, for the report: the nearest sample's distance along the
  // lap, the side as ridden, metres from the centre line.
  const where = (x, y, z) => {
    const j = t.nearest(x, z, -1);
    const ox = x - t.px[j];
    const oz = z - t.pz[j];
    return {
      s: Math.round(j * t.ds),
      side: t.tx[j] * oz - t.tz[j] * ox > 0 ? 'right' : 'left',
      d: +Math.abs(t.lateral(j, x, z)).toFixed(1),
      x: +x.toFixed(1),
      y: +y.toFixed(1),
      z: +z.toFixed(1),
    };
  };
  // The ridge's rock (def.land.ridge), faceted over the ground. On a 2 m grid
  // along (v) and across (w) its line, a corner is rock where the ridge lifts
  // the ground (terrainH with it against without it, 0.25 m or more) on its
  // top, a cliff or a ledge (Track.lastRidge 0 or 1). A cell with a rock
  // corner is drawn; its other corners sink 1 m under the drawn ground, so
  // the rock's edge goes into it. A rock corner stands on the highest drawn
  // ground within 1.2 m (so the ground's own 2 m triangles stay under it at
  // the cliffs' edges) + 0.45-0.8 m (+ 0.6 m beyond the fine ground, over the
  // outer ground's 20 m cells). Nothing grows on it.
  const ridgeRock = (RG) => {
    const D = 2;
    const NV = Math.ceil((RG.out + 5) / D);
    const NW = 45;
    const ax = -RG.uz;
    const az = RG.ux;
    const cols = 2 * NW + 1;
    const pts = [];
    const lift = (x, z) => {
      t.lastRidge = -1;
      const h = t.terrainH(x, z);
      const k = t.lastRidge;
      const save = t.land.ridge;
      t.land.ridge = null;
      const h0 = t.terrainH(x, z);
      t.land.ridge = save;
      return h - h0 > 0.25 && (k === 0 || k === 1) ? k : -1;
    };
    for (let a = -NV; a <= NV; a++) {
      for (let b = -NW; b <= NW; b++) {
        const v = a * D;
        const w = b * D;
        const x = RG.x + RG.ux * v + ax * w;
        const z = RG.z + RG.uz * v + az * w;
        const k = lift(x, z);
        let y = ground(x, z);
        if (k >= 0) {
          for (const [ox, oz] of [
                   [1.2, 0], [-1.2, 0], [0, 1.2], [0, -1.2], [0.85, 0.85],
                   [-0.85, 0.85], [0.85, -0.85], [-0.85, -0.85]]) {
            y = Math.max(y, ground(x + ox, z + oz));
          }
          y += 0.45 + 0.35 * (0.5 + 0.5 * nA(x * 1.37 + 3.1, z * 1.29 - 7.3)) +
              (inFine(x, z) ? 0 : 0.6);
          cover(x, z, 2);
        } else {
          y -= 1;
        }
        pts.push([x, y, z, k]);
      }
    }
    const pos = [];
    const col = [];
    const P = (a, b) => pts[a * cols + b];
    const wt = (q) => (q[3] === 0     ? 1.05 :
                           q[3] === 1 ? 0.95 :
                                        0.9) *
        (1 + 0.04 * nA(q[0] * 0.71 - 2.3, q[2] * 0.67 + 1.1));
    const tri = (A, B, C2) => {
      for (const q of [A, B, C2]) {
        pos.push(q[0], q[1], q[2]);
        const c = wt(q);
        col.push(c, c, c);
      }
    };
    let nRock = 0;
    for (let a = 0; a < 2 * NV; a++) {
      for (let b = 0; b < 2 * NW; b++) {
        const p00 = P(a, b);
        const p10 = P(a + 1, b);
        const p01 = P(a, b + 1);
        const p11 = P(a + 1, b + 1);
        if (p00[3] < 0 && p10[3] < 0 && p01[3] < 0 && p11[3] < 0) continue;
        nRock++;
        if ((a + b) & 1) {
          tri(p00, p01, p11);
          tri(p00, p11, p10);
        } else {
          tri(p00, p01, p10);
          tri(p10, p01, p11);
        }
      }
    }
    if (!nRock) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, archMat(PQ, K.wet));
    m.castShadow = false;
    m.receiveShadow = true;
    m.name = 'psRidge';
    sc.add(m);
    return {
      crestS: Math.round(RG.iC * t.ds),
      y: +RG.y.toFixed(2),
      cells: nRock,
      tris: pos.length / 9,
    };
  };
  for (const name in marks) {
    const kind = marks[name];
    const i0 = iOf(name);
    if (i0 < 0) continue;
    if (kind === 'lighthouse') {
      let iC = W(i0 - 350);
      for (let k = i0 - 350; k <= i0 - 40; k++) {
        if (t.py[W(k)] > t.py[iC]) iC = W(k);
      }
      let iA = i0;
      for (let k = i0; k <= i0 + 120; k++) {
        if (Math.abs(t.k[W(k)]) > Math.abs(t.k[iA])) iA = W(k);
      }
      // def.land.head: on the headland's top.
      const ux = t.px[iA] - t.px[iC];
      const uz = t.pz[iA] - t.pz[iC];
      const ul = Math.hypot(ux, uz) || 1;
      let best = t.head && t.head.turn === i0 ?
          {x: t.head.x, z: t.head.z, da: t.head.da} :
          null;
      if (!best) {
        for (const da of [0, 2, -2, 4, -4, 6, -6, 8, -8, 10, -10, 12, -12]) {
          const a = da * Math.PI / 180;
          const dx = (ux * Math.cos(a) - uz * Math.sin(a)) / ul;
          const dz = (ux * Math.sin(a) + uz * Math.cos(a)) / ul;
          for (let L = 20; L < 300 && !best; L += 1.5) {
            const x = t.px[iA] + dx * L;
            const z = t.pz[iA] + dz * L;
            const q = t.sea ? t.seaQ(x, z) : -1e9;
            // At the brow: no further on this line.
            if (q > -2.5) break;
            // With a sea: on the level cliff top, 2.5-4.5 m from the brow.
            if ((!t.sea ? L > 45 : q > -4.5 && q < -2.5) && clearAt(x, z, 6)) {
              best = {x, z, da};
            }
          }
          if (best) break;
        }
      }
      if (!best) continue;
      const {x, z} = best;
      const y = foot(x, z, 2.5) - 0.1;
      lighthouseInto(gb, x, y, z, white, red, grey);
      cover(x, z, 7);
      const lamp = new THREE.Mesh(
          new THREE.CylinderGeometry(1.1, 1.1, 1.9, 10)
              .translate(x, y + 14.6, z),
          new THREE.MeshBasicMaterial(
              {color: new THREE.Color(2.2, 1.75, 1.0)}));
      lamp.name = 'psLantern';
      sc.add(lamp);
      // The keeper's house beside it, on the land side.
      if (t.sea) {
        const hx = x - t.sea.dx * 7.5 + t.sea.dz * 2;
        const hz = z - t.sea.dz * 7.5 - t.sea.dx * 2;
        if (clearAt(hx, hz, 3.6)) {
          houseInto(
              gb, hx, foot(hx, hz, 3) - 0.1, hz, Math.atan2(t.sea.dx, t.sea.dz),
              5, 6, 3.1, white, roof);
          cover(hx, hz, 5);
        }
      }
      // Seen from the main straight? From the chase camera (2.5 m over the
      // road, 6 m behind) every 20 m from 150 m to the turn, the lines to the
      // tower's foot + 2 m and to its lantern, over the ground as drawn
      // (tools/circuit/sea.check.js asks the same of terrainH). No tree may
      // stand within 4 m of any of them.
      let clear = 1e9;
      for (let s = 150; s <= i0 * t.ds; s += 20) {
        const j = W(Math.round((s - 6) / t.ds));
        const ex = t.px[j];
        const ey = t.py[j] + 2.5;
        const ez = t.pz[j];
        const L = Math.hypot(x - ex, z - ez);
        for (const ty of [y + 2, y + 14.6]) {
          for (let d = 1; d < L - 3; d += 1) {
            const f = d / L;
            clear = Math.min(
                clear,
                ey + (ty - ey) * f -
                    ground(ex + (x - ex) * f, ez + (z - ez) * f));
          }
        }
        views.push([ex, ez, x, z, 4]);
      }
      info[name] = {
        kind,
        ...where(x, y, z),
        offLine: best.da,
        crestS: Math.round(iC * t.ds),
        apexS: Math.round(iA * t.ds),
        sightClear: +clear.toFixed(2),
      };
    } else if (kind === 'cypress') {
      let iC = i0;
      for (let k = i0 - 60; k <= i0 + 40; k++) {
        if (t.py[W(k)] > t.py[iC]) iC = W(k);
      }
      let iB = W(iC + 80);
      for (let k = iC; k <= iC + 80; k++) {
        if (Math.abs(t.k[W(k)]) > 1 / 90) {
          iB = W(k);
          break;
        }
      }
      const sd = inside(iB);
      const i = W(iC + 8);
      const sp = spot(i, sd, t.bar[sd][i] + 3.5, 2.2);
      if (!sp) continue;
      trees.push([3, sp.x, sp.y - 0.2, sp.z, r() * 6.283, 16 / 13]);
      cover(sp.x, sp.z, 4);
      info[name] = {
        kind,
        ...where(sp.x, sp.y, sp.z),
        h: 16,
        crestS: Math.round(iC * t.ds),
      };
    } else if (kind === 'arch') {
      let iC = -1;
      let up = false;
      for (let k = i0; k <= i0 + 450; k++) {
        const gr = (t.py[W(k + 10)] - t.py[W(k - 10)]) / (20 * t.ds);
        if (gr > 0.08) {
          up = true;
        } else if (up && gr < 0.015) {
          iC = W(k);
          break;
        }
      }
      if (iC < 0) continue;
      const nx = t.nx[iC];
      const nz = t.nz[iC];
      const tx = t.tx[iC];
      const tz = t.tz[iC];
      const ox = t.px[iC];
      const oz = t.pz[iC];
      let B0 = 0;
      let B1 = 0;
      let yr = -1e9;
      for (let k = -8; k <= 8; k++) {
        const j = W(iC + k);
        B0 = Math.max(B0, t.bar[0][j]);
        B1 = Math.max(B1, t.bar[1][j]);
        yr = Math.max(yr, t.py[j]);
      }
      const l0 = -(B0 + 2);
      const l1 = B1 + 2;
      const c = (l0 + l1) / 2;
      const a = (l1 - l0) / 2;
      const H = 15;
      // The inner face: at lateral l (from the centre line) it stands yIn(l)
      // high; at height y it is wIn(y) to either side of c.
      const yIn = (l) => {
        const u = Math.abs(l - c) / a;
        return u >= 1 ? -1e9 : yr + H * Math.pow(1 - u ** 4, 0.25);
      };
      const wIn = (y) =>
          (y <= yr         ? a :
               y >= yr + H ? 0 :
                             a * Math.pow(1 - ((y - yr) / H) ** 4, 0.25));
      const at = (l, y, sAl) =>
          new THREE.Vector3(ox + nx * l + tx * sAl, y, oz + nz * l + tz * sAl);
      // A corner inside the face goes out to it, the shorter way: up (near
      // the crown) or sideways (near the feet).
      const out = (v) => {
        const l = (v.x - ox) * nx + (v.z - oz) * nz;
        const s2 = (v.x - ox) * tx + (v.z - oz) * tz;
        const yi = yIn(l);
        if (v.y >= yi) return;
        const dV = yi - v.y;
        const dH = wIn(v.y) - Math.abs(l - c);
        if (dH < dV) {
          const l2 = c + Math.sign(l - c || 1) * (Math.abs(l - c) + dH + 0.02);
          v.set(ox + nx * l2 + tx * s2, v.y, oz + nz * l2 + tz * s2);
        } else {
          v.y = yi + 0.02;
        }
      };
      const N3 = new THREE.Vector3(nx, 0, nz);
      const T3 = new THREE.Vector3(tx, 0, tz);
      const UP = new THREE.Vector3(0, 1, 0);
      // One solid, faceted rock: a cross-section of 8 corners (a box with its
      // edges chamfered: th across the arch's line, dp along the road) swept
      // along the arch: up the left leg from under the ground, over the road
      // along the inner face (its inner side on the face, the deck's top
      // flat), down the right leg. Sizes: thOf, dpOf (as in the doc above);
      // below the feet the legs widen on as buttresses into the ground. Every
      // corner wobbles a little (each ring, and each corner by its own
      // noise), corners inside the face go out to it; flat-shaded, coloured
      // by the canyon's bands at their height.
      // rings: each [l, y (the ring's middle, metres over yr), nl, ny
      // (outward), th, dp].
      const rings = [];
      const P2 = [];
      for (let k = 0; k <= 400; k++) {
        const th = Math.PI * k / 400;
        const cs = Math.cos(th);
        const sn = Math.sin(th);
        P2.push([
          c - a * Math.sign(cs) * Math.sqrt(Math.abs(cs)),
          H * Math.sqrt(sn),
        ]);
      }
      const Ls = [0];
      for (let k = 1; k < P2.length; k++) {
        Ls.push(
            Ls[k - 1] +
            Math.hypot(P2[k][0] - P2[k - 1][0], P2[k][1] - P2[k - 1][1]));
      }
      const NP = Math.round(Ls[Ls.length - 1] / 2.6);
      const feet = [];
      const gyF = [-1, 1].map((sg) => {
        const pf = at((sg < 0 ? l0 : l1) + sg * 5, 0, 0);
        return foot(pf.x, pf.z, 6) - yr;
      });
      const thOf = (f) => 5.2 + 6 * Math.pow(1 - f, 2);
      const dpOf = (f) => 7 + 4.5 * Math.pow(1 - f, 1.5);
      const leg = (sg, down) => {
        const L = [];
        const th0 = thOf(0);
        const dp0 = dpOf(0);
        const lf = sg < 0 ? l0 : l1;
        for (let y = -1.6; y > gyF[sg < 0 ? 0 : 1] - 3.5; y -= 2.6) {
          const g = -y;
          L.push([
            lf + sg * (th0 + 0.45 * g) / 2,
            y,
            sg,
            0,
            th0 + 0.45 * g,
            dp0 + 0.55 * g,
          ]);
        }
        return down ? L : L.reverse();
      };
      rings.push(...leg(-1, false));
      for (let q = 0; q <= NP; q++) {
        const Lq = Ls[Ls.length - 1] * q / NP;
        let k = 1;
        while (k < Ls.length - 1 && Ls[k] < Lq) {
          k++;
        }
        const [l, y] = P2[k];
        const gl = 4 * (l - c) ** 3 / a ** 4;
        const gy = 4 * Math.max(y, 0) ** 3 / H ** 4;
        const gn = Math.hypot(gl, gy) || 1;
        const nl = gl / gn;
        const ny = gy / gn;
        const th = thOf(y / H);
        rings.push([l + nl * th / 2, y + ny * th / 2, nl, ny, th, dpOf(y / H)]);
      }
      rings.push(...leg(1, true));
      // The section: (n, along the road).
      const CS = [
        [1, 0.68],
        [0.72, 1],
        [-0.72, 1],
        [-1, 0.68],
        [-1, -0.68],
        [-0.72, -1],
        [0.72, -1],
        [1, -0.68],
      ];
      const V = rings.map(([l, y, nl, ny, th, dp], k) => {
        const jr = 1 + 0.1 * (r() - 0.5);
        const sh = (r() - 0.5) * 0.9;
        const Nn =
            new THREE.Vector3().addScaledVector(N3, nl).addScaledVector(UP, ny);
        const C0 = at(l, yr + y, sh);
        return CS.map(([u, w], j) => {
          const v =
              C0.clone()
                  .addScaledVector(
                      Nn,
                      u * th / 2 * jr *
                          (1 + 0.09 * nA(k * 1.7 + j * 2.3, j * 0.9 - k)))
                  .addScaledVector(
                      T3,
                      w * dp / 2 * (1 + 0.08 * nA(j * 3.1 - k * 0.7, k * 1.3)));
          out(v);
          return v;
        });
      });
      // The colour is the canyon's banded rock itself, per pixel at the
      // arch's own heights (archMat: bandGLSL, as the terrain has it); the
      // vertex colour only weathers it: the inner face (the arch's underside)
      // darker, as under the buttes' tiers, the top edge of the deck lighter,
      // and every facet a few per cent lighter or darker.
      const WT = [1.04, 1.02, 0.92, 0.84, 0.84, 0.92, 1.02, 1.04];
      const wtOf = (k, j) => {
        const ny = rings[k][3];
        return j === 0 || j === 7 ? 1 + 0.04 + 0.05 * Math.max(0, ny) :
            j === 1 || j === 6    ? 1 + 0.02 * (1 + Math.max(0, ny)) :
                                    WT[j];
      };
      const pos = [];
      const col = [];
      const e1 = new THREE.Vector3();
      const e2 = new THREE.Vector3();
      const cr = new THREE.Vector3();
      // A, B2, C2: [corner, weathering]; wound to face away from the
      // section's middle, so drawn from outside.
      const tri = (A, B2, C2, mid) => {
        e1.subVectors(B2[0], A[0]);
        e2.subVectors(C2[0], A[0]);
        cr.crossVectors(e1, e2);
        const o = new THREE.Vector3()
                      .add(A[0])
                      .add(B2[0])
                      .add(C2[0])
                      .multiplyScalar(1 / 3)
                      .sub(mid);
        const fj = 1 + 0.06 * (r() - 0.5);
        for (const [v, wt] of cr.dot(o) >= 0 ? [A, B2, C2] : [A, C2, B2]) {
          pos.push(v.x, v.y, v.z);
          col.push(wt * fj, wt * fj, wt * fj);
        }
      };
      const midOf = (k) => V[k].reduce((m, v) => m.add(v), new THREE.Vector3())
                               .multiplyScalar(1 / 8);
      const Vw = (k, j) => [V[k][j], wtOf(k, j)];
      for (let k = 0; k + 1 < V.length; k++) {
        const m = midOf(k).add(midOf(k + 1)).multiplyScalar(0.5);
        for (let j = 0; j < 8; j++) {
          const j1 = (j + 1) % 8;
          tri(Vw(k, j), Vw(k, j1), Vw(k + 1, j1), m);
          tri(Vw(k, j), Vw(k + 1, j1), Vw(k + 1, j), m);
        }
      }
      // The ends, under the ground.
      for (const k of [0, V.length - 1]) {
        const m = midOf(k);
        const o = midOf(k ? k - 1 : 1);
        for (let j = 1; j < 7; j++) {
          tri(Vw(k, 0), Vw(k, j), Vw(k, j + 1), o);
        }
      }
      for (const sg of [-1, 1]) {
        feet.push(+((sg < 0 ? -l0 : l1) - (sg < 0 ? B0 : B1)).toFixed(2));
      }
      const ag = new THREE.BufferGeometry();
      ag.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      ag.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      ag.computeVertexNormals();
      ag.computeBoundingSphere();
      const am = new THREE.Mesh(ag, archMat(PQ, K.wet));
      am.castShadow = false;
      am.receiveShadow = true;
      am.name = 'psArch';
      sc.add(am);
      // The least clearance over the ride (road, kerbs and apron) and inside
      // the barriers, from its corners; and of all corners under 9 m over the
      // road, the lowest one's metres past the barrier on its own side.
      const ride = [0, 1].map((sd) => {
        let m = 0;
        for (let k = -8; k <= 8; k++) {
          const j = W(iC + k);
          m = Math.max(
              m, t.kerbEdge(sd, j) + (t.apronW ? t.apronW[sd][j] : 0) + 0.6);
        }
        return m;
      });
      let clrRide = 1e9;
      let clrBar = 1e9;
      let low = 1e9;
      const pp = pos;
      for (let k = 0; k < pp.length; k += 3) {
        const j = t.nearest(pp[k], pp[k + 2], iC);
        const l = t.lateral(j, pp[k], pp[k + 2]);
        const sd = l < 0 ? 0 : 1;
        const hy = pp[k + 1] - t.py[j];
        if (Math.abs(l) <= ride[sd]) clrRide = Math.min(clrRide, hy);
        if (Math.abs(l) <= t.bar[sd][j]) clrBar = Math.min(clrBar, hy);
        if (hy < 9) low = Math.min(low, Math.abs(l) - t.bar[sd][j]);
      }
      // Seen on the climb: from the chase camera every 20 m from the foot of
      // the turn to 30 m before the crest, the lines to the arch's top and to
      // the middle of its underside, over the ground as drawn
      // (tools/circuit/canyon.check.js asks the same of terrainH).
      const top = at(c, yr + H + 5, 0);
      const sight = [1e9, 1e9];
      for (let sm = i0 * t.ds; sm <= iC * t.ds - 30; sm += 20) {
        const j = W(Math.round((sm - 6) / t.ds));
        const ex = t.px[j];
        const ey = t.py[j] + 2.5;
        const ez = t.pz[j];
        const L = Math.hypot(top.x - ex, top.z - ez);
        [top.y, yr + H].forEach((ty, q) => {
          for (let d = 1; d < L - 6; d += 1) {
            const f2 = d / L;
            sight[q] = Math.min(
                sight[q],
                ey + (ty - ey) * f2 -
                    ground(ex + (top.x - ex) * f2, ez + (top.z - ez) * f2));
          }
        });
        views.push([ex, ez, top.x, top.z, 4]);
      }
      cover(ox, oz, 4);
      for (const sg of [-1, 1]) {
        const pf = at((sg < 0 ? l0 : l1) + sg * 4, 0, 0);
        cover(pf.x, pf.z, 7);
      }
      info[name] = {
        kind,
        ...where(ox + nx * c, yr, oz + nz * c),
        crestS: Math.round(iC * t.ds),
        span: +(l1 - l0).toFixed(1),
        h: H,
        bars: [+B0.toFixed(1), +B1.toFixed(1)],
        ride: ride.map((v) => +v.toFixed(1)),
        clearRide: +clrRide.toFixed(2),
        clearBar: +clrBar.toFixed(2),
        lowPastBar: +low.toFixed(2),
        feetPastBar: feet,
        rings: rings.length,
        shadow: false,
        sightTop: +sight[0].toFixed(2),
        sightUnder: +sight[1].toFixed(2),
      };
    } else if (kind === 'cairns') {
      const J = t.def.jump;
      const RG = t.land && t.land.ridge;
      const iL = J ? W(Math.round((J[0] + J[1] + J[2]) / t.ds)) :
          RG       ? RG.iC :
                     i0;
      const its = [];
      info[name] = {lipS: Math.round(iL * t.ds), items: its};
      const R = new RockSet(PQ, K.wet);
      const UP = new THREE.Vector3(0, 1, 0);
      const X = new THREE.Vector3(1, 0, 0);
      const Z = new THREE.Vector3(0, 0, 1);
      // (The ridge) the tower's spot on its top: out along its line from 12 m
      // past the barrier, the top 3 m wide either side of it and all the
      // ground under its foot 4 m or more over the road at the crest.
      const onTop = (x, z) => {
        t._ridgeY(x, z, 0);
        return t.lastRidge === 0;
      };
      const ridgeSpot = (sd) => {
        const sg = sd ? 1 : -1;
        const ax = -RG.uz;
        const az = RG.ux;
        for (let v = t.bar[sd][iL] + 12; v < t.bar[sd][iL] + 60; v += 0.5) {
          const x = RG.x + RG.ux * sg * v;
          const z = RG.z + RG.uz * sg * v;
          if (!onTop(x, z) || !onTop(x + ax * 3, z + az * 3) ||
              !onTop(x - ax * 3, z - az * 3) ||
              !onTop(x + RG.ux * sg * 3, z + RG.uz * sg * 3)) {
            continue;
          }
          const g = clearAt(x, z, 2.6);
          if (g && foot(x, z, 2.4) > RG.y + 4) return {x, z, y: g.y};
        }
        return null;
      };
      for (const sd of [0, 1]) {
        const sp =
            RG ? ridgeSpot(sd) : spot(iL, sd, t.bar[sd][iL] + 3 + 2.6, 2.6);
        if (!sp) continue;
        // The tower: four pieces narrowing up, 2 m each and overlapping, then
        // a wider, flatter cap.
        const hT = 8 + r() * 2;
        const n = 4;
        const y0 = foot(sp.x, sp.z, 2.4) - 0.6;
        const hp = (hT - 1.4) / n;
        let y = y0;
        for (let k = 0; k < n; k++) {
          const rr = 2.3 - k * 0.3 + (r() - 0.5) * 0.2;
          const a2 = r() * 6.283;
          R.add(
              r, sp.x + (r() - 0.5) * 0.3, y + hp * 0.5,
              sp.z + (r() - 0.5) * 0.3,
              new THREE.Vector3(Math.cos(a2), 0, Math.sin(a2))
                  .multiplyScalar(rr),
              UP.clone().multiplyScalar(hp * 0.68),
              new THREE.Vector3(-Math.sin(a2), 0, Math.cos(a2))
                  .multiplyScalar(rr * 0.85),
              null, 0.9 + r() * 0.16);
          y += hp;
        }
        R.add(
            r, sp.x, y + 0.5, sp.z, X.clone().multiplyScalar(2.5),
            UP.clone().multiplyScalar(0.75), Z.clone().multiplyScalar(2.2),
            null, 1.05);
        cover(sp.x, sp.z, 4);
        its.push({
          kind: 'tower',
          ...where(sp.x, y0, sp.z),
          h: +(y + 1.25 - y0).toFixed(1),
          ...(RG ? {overRoad: +(y0 + 0.6 - RG.y).toFixed(1)} : {}),
        });
        // The cairn: five flat stones, each smaller, a little askew, 9 m
        // before the tower.
        const cp = spot(W(iL - 9), sd, t.bar[sd][W(iL - 9)] + 2 + 1.2, 1.2);
        if (!cp) continue;
        let yc = foot(cp.x, cp.z, 1) - 0.15;
        for (let k = 0; k < 5; k++) {
          const rr = 0.95 - k * 0.14;
          const ht = 0.24 + r() * 0.06;
          const a2 = r() * 6.283;
          R.add(
              r, cp.x + (r() - 0.5) * 0.12, yc + ht, cp.z + (r() - 0.5) * 0.12,
              new THREE.Vector3(Math.cos(a2), 0, Math.sin(a2))
                  .multiplyScalar(rr),
              UP.clone().multiplyScalar(ht),
              new THREE.Vector3(-Math.sin(a2), 0, Math.cos(a2))
                  .multiplyScalar(rr * 0.8),
              null, 1.12 + r() * 0.1);
          yc += ht * 1.7;
        }
        cover(cp.x, cp.z, 2);
        its.push({
          kind: 'cairn',
          ...where(cp.x, cp.y, cp.z),
          h: +(yc - cp.y).toFixed(1),
        });
      }
      if (R.n) sc.add(R.mesh('psTowers', true));
      // After the towers: it covers the ground they would ask for.
      if (RG) info[name].ridge = ridgeRock(RG);
    } else if (kind === 'windmill') {
      // Straight ahead on the long straight, outside the turn at its end: on
      // the line of the straight, or a little off it, 45 m past the barrier or
      // more. No tree on the lines from the chase camera to it.
      const j = W(i0 - 40);
      let best = null;
      for (const da of [3, -3, 5, -5, 7, -7, 0, 9, -9]) {
        const a = da * Math.PI / 180;
        const dx = t.tx[j] * Math.cos(a) - t.tz[j] * Math.sin(a);
        const dz = t.tx[j] * Math.sin(a) + t.tz[j] * Math.cos(a);
        for (let L = 100; L < 190 && !best; L += 3) {
          const x = t.px[j] + dx * L;
          const z = t.pz[j] + dz * L;
          const g = clearAt(x, z, 8);
          if (g && g.e > 30) best = {x, z, da};
        }
        if (best) break;
      }
      if (!best) continue;
      const {x, z} = best;
      const y = foot(x, z, 3.4) - 0.1;
      // It faces the riders, turned a little out of their line.
      const ry = Math.atan2(-t.tx[j], -t.tz[j]) + 0.35;
      const wood = wc('#4d3f35');
      windmillInto(gb, x, y, z, ry, white, wc('#3f4147'), wood);
      cover(x, z, 9);
      const hub = new THREE.Group();
      hub.position.set(
          x + Math.sin(ry) * 4.0, y + 13.3, z + Math.cos(ry) * 4.0);
      hub.rotation.y = ry;
      const sails = new THREE.Mesh(
          sailsGeometry(wood, wc('#e6dcc4')),
          new THREE.MeshStandardMaterial(
              {vertexColors: true, roughness: 0.9, side: THREE.DoubleSide}));
      sails.name = 'psSails';
      hub.add(sails);
      sc.add(hub);
      ctx.turn(sails);
      const hx = x + Math.cos(ry) * 13;
      const hz = z - Math.sin(ry) * 13;
      if (clearAt(hx, hz, 5)) {
        houseInto(
            gb, hx, foot(hx, hz, 5) - 0.2, hz, ry, 9, 6, 3.2, white, roof);
        cover(hx, hz, 7);
      }
      for (let s = i0 * t.ds - 420; s <= i0 * t.ds; s += 30) {
        const q = W(Math.round(s / t.ds));
        views.push([t.px[q], t.pz[q], x, z, 7]);
      }
      info[name] = {kind, ...where(x, y, z), offLine: best.da};
    } else if (kind === 'sheep') {
      // Flocks on the meadows: the first inside the turn, more along the lap,
      // 14-60 m past the barrier, in loose groups.
      const wool = [wc('#e4dcc8'), wc('#d8cfb9'), wc('#ece6d6')];
      const dark = wc('#3a332e');
      const at = [i0 + 20];
      for (let k = 1; k < 8; k++) {
        at.push(i0 + Math.round(k * N / 8));
      }
      let n = 0;
      const flocks = [];
      for (const k0 of at) {
        const f = new GeoBuilder();
        for (let tr = 0; tr < 40 && f.empty; tr++) {
          // The first: inside the turn, from just before it to well past it.
          const own = k0 === at[0];
          const i =
              W(own ? i0 - 40 + Math.round(r() * 170) :
                      k0 + Math.round((r() - 0.5) * 60));
          const sd = own ? inside(at[0]) : r() < 0.5 ? 0 : 1;
          const sg = sd ? 1 : -1;
          const d = t.bar[sd][i] + (own ? 9 + r() * 14 : 18 + r() * 26);
          const fx = t.px[i] + t.nx[i] * sg * d;
          const fz = t.pz[i] + t.nz[i] * sg * d;
          const g = clearAt(fx, fz, own ? 3 : 9);
          if (!g || g.e < (own ? 7 : 16)) continue;
          const put = [];
          for (let q = 0; q < 40 && put.length < 14; q++) {
            const a = r() * 6.283;
            const rr = 2 + 13 * Math.sqrt(r());
            const x = fx + Math.cos(a) * rr;
            const z = fz + Math.sin(a) * rr;
            const h = clearAt(x, z, 1.2);
            if (!h || h.e < 5 ||
                put.some(([u, v]) => Math.hypot(u - x, v - z) < 1.7)) {
              continue;
            }
            put.push([x, z]);
            sheepInto(
                f, x, h.y - 0.03, z, r() * 6.283, 0.9 + r() * 0.25, r() < 0.7,
                wool[Math.floor(r() * 3)], dark, ground);
          }
          for (const [x, z] of put) {
            cover(x, z, 1);
          }
          n += put.length;
          if (put.length) flocks.push({...where(fx, g.y, fz), n: put.length});
        }
        if (f.empty) continue;
        const m = new THREE.Mesh(
            f.build(),
            new THREE.MeshStandardMaterial({vertexColors: true, roughness: 1}));
        m.castShadow = m.receiveShadow = true;
        m.name = 'psSheep';
        sc.add(m);
      }
      info[name] = {kind, n, flocks};
    } else if (kind === 'edge') {
      const E = t.land && t.land.edge;
      if (E) {
        info[name] = {
          kind,
          s0: E.s0,
          s1: E.s1,
          side: E.side > 0 ? '+n' : '-n',
          depth: E.depth,
        };
      }
    } else if (kind === 'needles') {
      const ks = [];
      for (let k = i0 - 10; k <= i0 + 420; k++) {
        ks.push(t.k[W(k)]);
      }
      const sg = Math.sign(ks.reduce((a, b) => a + b, 0)) || 1;
      const km = Math.max(...ks.map((v) => v * sg));
      const runs = [];
      for (let k = 0; k < ks.length; k++) {
        if (ks[k] * sg > km * 0.5) {
          const last = runs[runs.length - 1];
          if (last && last[1] === k - 1) {
            last[1] = k;
          } else {
            runs.push([k, k]);
          }
        }
      }
      runs.sort((a, b) => (b[1] - b[0]) - (a[1] - a[0]));
      const two = runs.slice(0, 2).sort((a, b) => a[0] - b[0]);
      info[name] = [];
      for (const [a, b] of two) {
        const iA = W(i0 - 10 + Math.round((a + b) / 2));
        const sd = inside(iA);
        const sp = spot(iA, sd, t.bar[sd][iA] + 7, 3.4);
        if (!sp) continue;
        const h = 12 + r() * 3;
        rocks.add(
            needleGeometry(r, h, 2.3 + r() * 0.6),
            M(sp.x, sp.y, sp.z, 0, r() * 6.283, 0), wc('#cfc8b8'));
        cover(sp.x, sp.z, 5);
        info[name].push(
            {kind: 'needle', ...where(sp.x, sp.y, sp.z), h: +h.toFixed(1)});
      }
    }
  }
  // White houses far off: on the land side, 220-600 m from the road and 60 m
  // from the brow or more, 160 m apart, on gentle ground.
  const hs = [];
  for (let k = 0; k < 600 && hs.length < nHouses; k++) {
    const i = Math.floor(r() * N);
    const sg = r() < 0.5 ? 1 : -1;
    const d = 220 + r() * 380;
    const x = t.px[i] + t.nx[i] * sg * d;
    const z = t.pz[i] + t.nz[i] * sg * d;
    if ((t.sea && t.seaQ(x, z) > -60) || ctx.dRoad(x, z) < 200 ||
        hs.some(([a, b]) => Math.hypot(a - x, b - z) < 160)) {
      continue;
    }
    const y = ground(x, z);
    const fy = foot(x, z, 8);
    if (y - fy > 2.5) continue;
    const w = 6 + r() * 3;
    const dd = 5 + r() * 3;
    houseInto(
        gb, x, fy - 0.3, z, r() * 6.283, w, dd, 3 + r() * 2.5, white, roof);
    hs.push([x, z]);
  }
  info.houses = hs.map(([x, z]) => ({
                         x: Math.round(x),
                         z: Math.round(z),
                         road: Math.round(ctx.dRoad(x, z)),
                       }));
  if (!gb.empty) {
    const m = new THREE.Mesh(
        gb.build(),
        new THREE.MeshStandardMaterial({vertexColors: true, roughness: 0.85}));
    m.castShadow = m.receiveShadow = true;
    m.name = 'psMarks';
    sc.add(m);
  }
  if (!rocks.empty) {
    const m = new THREE.Mesh(
        rocks.build(),
        new THREE.MeshStandardMaterial(
            {vertexColors: true, roughness: 1, flatShading: true}));
    m.castShadow = m.receiveShadow = true;
    m.name = 'psNeedles';
    sc.add(m);
  }
  return {trees, info, views};
}

// -------------------------------------------------- sand blown onto the road

/**
 * Where the sand drifts on the road lie (a look with sand: the canyon),
 * chosen once per track from its own data (the same every time: S.seed).
 *
 * On the edge the wind comes over (S.wind), the more squarely the better,
 * most where a bank or the land rises beside the road or a bend has just
 * ended (a corner exit). Never within 60 m after the start and finish line
 * nor in the 90 m before it (the grid), never on the gorge's side (the sand
 * comes off the land), never within 5 m of an apex kerb (a kerb on a bend's
 * inside: its paint stays clear). El Salto's notch in its ridge (the ridge's
 * crest) and the exit of S.exitOf's last bend first, where the wind brings
 * sand there; then the best of the rest, a little shuffled (scores over
 * 0.22), S.gap metres apart, at most S.n in all, each 20-60 m long.
 * @param {!Object} t The track.
 * @param {!Object} S The look's sand: { wind, seed, n, gap, exitOf }.
 * @return {!Array<!Object>} [{ s0, s1, sd (0 the -n side, 1 the +n side), a
 *     (how much: 0.75-1) }] in order along the lap.
 */
function sandDrifts(t, S) {
  const N = t.n;
  const ds = t.ds;
  const L = N * ds;
  const wx = S.wind[0];
  const wz = S.wind[1];
  const rng = AX.RNG(S.seed);
  const w = (i) => t.wr(i);
  const M = Math.round(1 / ds);
  const K0 = 1 / 400;
  const E = t.def.land && t.def.land.edge;
  const R = t.land && t.land.ridge;
  const TU = (t.def.turns || []).slice().sort((p, q) => p[0] - q[0]);
  // Per side and sample: how squarely the wind comes over that edge (0: from
  // the other side or along the road ... 1: straight across).
  const exp = [0, 1].map((sd) => {
    const g = sd ? 1 : -1;
    const a = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      a[i] = Math.max(0, -g * (t.nx[i] * wx + t.nz[i] * wz));
    }
    return a;
  });
  const apex = [0, 1].map((sd) => {
    const a = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      a[i] = t.kerb[sd][i] && (t.k[i] > 0) === (sd === 1) &&
              Math.abs(t.k[i]) > K0 ?
          1 :
          0;
    }
    return a;
  });
  const score = [0, 1].map((sd) => {
    const g = sd ? 1 : -1;
    const a = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const s = i * ds;
      if (s < 60 || s > L - 90) continue;
      if (E && (E[2] > 0) === (sd === 1) && s > E[0] - 60 && s < E[1] + 60) {
        continue;
      }
      const e = exp[sd][i];
      if (e < 0.35) continue;
      const Lb = t.bar[sd][i] + 7;
      const bank =
          t.terrainH(t.px[i] + g * t.nx[i] * Lb, t.pz[i] + g * t.nz[i] * Lb) -
          t.py[i];
      let kx = 0;
      for (let o = 10; o <= 70; o += 5) {
        kx = Math.max(kx, Math.abs(t.k[w(i - o * M)]));
      }
      const exit = kx > 1 / 110 && Math.abs(t.k[i]) < kx * 0.5 ? 0.6 : 0;
      a[i] = e * (0.4 + 0.5 * smoothstep(0.3, 3.5, bank) + exit);
    }
    return a;
  });
  const zones = [];
  const free = (s0, s1) =>
      zones.every((z) => s1 + S.gap < z.s0 || s0 > z.s1 + S.gap);
  const mean = (sd, c, len) => {
    let m = 0;
    let k = 0;
    for (let s = c - len / 2; s <= c + len / 2; s += 2) {
      m += score[sd][w(Math.round(s / ds))];
      k++;
    }
    return m / k;
  };
  const onApex = (sd, s0, s1) => {
    for (let s = s0 - 5; s <= s1 + 5; s += 1) {
      if (apex[sd][w(Math.round(s / ds))]) return true;
    }
    return false;
  };
  const place = (sd, c, len) => {
    const s0 = c - len / 2;
    const s1 = c + len / 2;
    if (s0 < 60 || s1 > L - 90 || !free(s0, s1) || onApex(sd, s0, s1) ||
        !(mean(sd, c, len) > 0.2)) {
      return false;
    }
    zones.push({s0, s1, sd, a: 0.75 + 0.25 * rng()});
    return true;
  };
  const side = (c) => {
    const i = w(Math.round(c / ds));
    return exp[1][i] > exp[0][i] ? 1 : 0;
  };
  // On its crest, the notch: centred on it.
  if (R) {
    const len = 30 + 20 * rng();
    place(side(R.iC * ds), R.iC * ds, len);
  }
  const k = TU.findIndex((q) => q[1] === S.exitOf);
  // The exit of its last bend: where the road, before the next turn, last ran
  // curved; the drift starts 10 m on.
  if (k >= 0) {
    const i0 = Math.round(TU[k][0] / ds);
    let j = Math.round((k + 1 < TU.length ? TU[k + 1][0] : L) / ds) - 1;
    while (j > i0 && Math.abs(t.k[w(j)]) < K0) {
      j--;
    }
    const len = 30 + 20 * rng();
    const c = j * ds + 10 + len / 2;
    place(side(c), c, len);
  }
  const cand = [];
  for (const sd of [0, 1]) {
    for (let s = 80; s < L - 110; s += 10) {
      const m = mean(sd, s, 40);
      if (m > 0.22) cand.push([m * (0.8 + 0.4 * rng()), sd, s]);
    }
  }
  cand.sort((p, q) => q[0] - p[0] || p[2] - q[2] || p[1] - q[1]);
  for (const [, sd, c] of cand) {
    if (zones.length >= S.n) break;
    place(sd, c, 20 + 40 * rng());
  }
  return zones.sort((p, q) => p.s0 - q.s0);
}

// ------------------------- Dirt that remembers: the wear of the Motard's
// dirt section.

// The wear data per track id, kept while the world is rebuilt (base: the
// fresh dirt that reset() goes back to).
const WEAR = {};
/**
 * The wear of a track's dirt section: one byte per 4 x 4.6 cm of its
 * surface, how far the tyres have pressed and dug in there (0 untouched ...
 * 255 a full rut). Every wheel that rolls over it leaves its line, a
 * spinning, sliding or landing one a deeper and wider one; lines on lines
 * become ruts. The road shader reads it for colour (pressed, damp earth is
 * darker, the crumbs thrown up beside a rut lighter) and for relief. Every
 * race starts on fresh dirt (reset, from game.js setupSession): the ruts are
 * the ones ridden in this race.
 * @param {!Object} tr The track with the dirt section (def.dirt).
 * @param {number} Wd The width the texture covers across the road [m].
 * @return {!Object} { tex, roll, flush, reset, range, data }: the texture,
 *     roll(key, x, z, hint, A, rad) for a wheel, flush(renderer) once a
 *     frame, reset() for a new race, range (dirt start, end along the
 *     ribbon [m], Wd, 0) and the raw bytes.
 */
function dirtWear(tr, Wd) {
  const S = new Float32Array(tr.n);
  for (let i = 1; i < tr.n; i++) {
    S[i] =
        S[i - 1] + Math.hypot(tr.px[i] - tr.px[i - 1], tr.pz[i] - tr.pz[i - 1]);
  }
  const ix = (m) => Math.max(0, Math.min(tr.n - 1, Math.round(m / tr.ds)));
  // D: along the ribbon's own distance (aRd.y); 2 cm a texel.
  const D = [S[ix(tr.def.dirt[0])], S[ix(tr.def.dirt[1])]];
  const TW = 4096;
  const TH = 512;
  const du = (D[1] - D[0]) / TW;
  const dv = Wd / TH;
  let w = WEAR[tr.id];
  if (!w) {
    const data = new Uint8Array(TW * TH);
    // A little life before the first wheel: the middle of the lane is
    // faintly pressed by whoever rode here before.
    for (let v = 0; v < TH; v++) {
      for (let u = 0; u < TW; u++) {
        const l = (v / TH - 0.5) * Wd;
        const sm = u * du;
        data[v * TW + u] = Math.max(
                               0,
                               24 * Math.exp(-l * l / 5) *
                                   (0.55 + 0.45 * nA(sm * 0.35, l * 0.8))) |
            0;
      }
    }
    w = WEAR[tr.id] = {data, base: data.slice()};
  }
  const data = w.data;
  const last = {};
  const tex = new THREE.DataTexture(data, TW, TH, THREE.LuminanceFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  tex.unpackAlignment = 1;
  const dirty = [1e9, 1e9, -1, -1];
  const P0 = new THREE.Vector2();
  const stamp = (sm, l, a, rad) => {
    const u = (sm - D[0]) / du;
    const v = (l / Wd + 0.5) * TH;
    const ru = rad / du;
    const rv = rad / dv;
    const u0 = Math.max(0, Math.floor(u - 2.2 * ru));
    const u1 = Math.min(TW - 1, Math.ceil(u + 2.2 * ru));
    const v0 = Math.max(0, Math.floor(v - 2.2 * rv));
    const v1 = Math.min(TH - 1, Math.ceil(v + 2.2 * rv));
    if (u0 < dirty[0]) dirty[0] = u0;
    if (v0 < dirty[1]) dirty[1] = v0;
    if (u1 > dirty[2]) dirty[2] = u1;
    if (v1 > dirty[3]) dirty[3] = v1;
    for (let vv = v0; vv <= v1; vv++) {
      for (let uu = u0; uu <= u1; uu++) {
        const ex = (uu - u) / ru;
        const ey = (vv - v) / rv;
        const k = vv * TW + uu;
        const o = data[k];
        data[k] = Math.min(
            255, o + (255 - o) * a * Math.exp(-(ex * ex + ey * ey)) + 0.5);
      }
    }
  };
  // A wheel on the dirt.
  // - key: one per wheel
  // - (x, z): its contact point
  // - hint: the bike's place on the track
  // - A: how much one pass presses in (0 lifts the wheel, 0.3 a rolling
  //   tyre, more when it digs)
  // - rad: half the line's width [m]
  const roll = (key, x, z, hint, A, rad) => {
    if (!(A > 0)) {
      last[key] = null;
      return;
    }
    const j = tr.nearest(x, z, hint);
    const sm = S[j] + tr.along(j, x, z);
    const l = tr.lateral(j, x, z);
    if (sm < D[0] - 0.5 || sm > D[1] + 0.5) {
      last[key] = null;
      return;
    }
    // The stamps, every 5 cm, overlap: together they make one pass.
    const a = 1 - Math.pow(1 - Math.min(A, 0.95), 0.05 / (rad * 1.77));
    const q = last[key];
    if (q && Math.abs(sm - q[0]) + Math.abs(l - q[1]) < 2.5) {
      const n = Math.max(1, Math.ceil(Math.hypot(sm - q[0], l - q[1]) / 0.05));
      for (let k = 1; k <= n; k++) {
        stamp(q[0] + (sm - q[0]) * k / n, q[1] + (l - q[1]) * k / n, a, rad);
      }
    } else {
      stamp(sm, l, a, rad);
    }
    last[key] = [sm, l];
  };
  // Once a frame, before drawing: copy just the pressed rectangle into the
  // texture on the GPU.
  const flush = (renderer) => {
    if (dirty[2] < 0) return;
    const [u0, v0, u1, v1] = dirty;
    const w = u1 - u0 + 1;
    const h = v1 - v0 + 1;
    const sub = new Uint8Array(w * h);
    for (let v = 0; v < h; v++) {
      sub.set(data.subarray((v0 + v) * TW + u0, (v0 + v) * TW + u0 + w), v * w);
    }
    const st = new THREE.DataTexture(sub, w, h, THREE.LuminanceFormat);
    P0.set(u0, v0);
    if (tex.version > 0 && renderer.copyTextureToTexture) {
      renderer.copyTextureToTexture(P0, st, tex);
    } else {
      tex.needsUpdate = true;
    }
    dirty[0] = dirty[1] = 1e9;
    dirty[2] = dirty[3] = -1;
  };
  // A new race: the dirt as it was before the first wheel (the whole texture
  // goes up again, once, at the start).
  const reset = () => {
    data.set(w.base);
    for (const k in last) {
      delete last[k];
    }
    dirty[0] = dirty[1] = 1e9;
    dirty[2] = dirty[3] = -1;
    tex.needsUpdate = true;
  };
  return {
    tex,
    roll,
    flush,
    reset,
    range: new THREE.Vector4(D[0], D[1], Wd, 0),
    data,
  };
}

// A straw bale, 1.12 m long with its two twines (a real road's bale edges;
// the circuits have tyre stacks in their place).
const BALE_L = 1.12;
function baleGeometry() {
  const gb = new GeoBuilder();
  gb.add(roundedBox(BALE_L, 0.42, 0.52, 0.06, 2), M(0, 0.21, 0), P.bale);
  // The two twines.
  for (const x of [-0.3, 0.3]) {
    gb.add(roundedBox(0.03, 0.43, 0.53, 0.01, 1), M(x, 0.21, 0), P.baleDark);
  }
  return gb.build();
}

// A circuit's tyre stack, on the line and in the footprint the straw bales
// had: two columns of four old tyres side by side (1.12 m along x, 0.56 m
// deep, 0.84 m high), each tyre an eight-sided ring bulging at its middle, so
// the facets tell one tyre from the next; the top tyre's hole shows dark.
// The three facets of each tyre that face +z (the road, as placed) carry
// aPaint = 1: there the instance colour stands in for the rubber's (tyreMat):
// the painted face of every second stack, or the rubber's own colour on a
// plain one.
const TYRE_N = 8;
const TYRE_H = 0.21;
const TYRE_R = [0.245, 0.28];
const TYRE_HOLE = 0.13;
const RUBBER = ['#2b2c2f', '#323337', '#27282b', '#2f3033'].map(C);
const RUBBER_PLAIN = C('#2d2e31');
const RUBBER_HOLE = C('#151517');
function tyreStackGeometry() {
  const pos = [];
  const nor = [];
  const col = [];
  const pnt = [];
  const idx = [];
  const va = new THREE.Vector3();
  const vb = new THREE.Vector3();
  const vn = new THREE.Vector3();
  // One flat quad a b c d (each [x, y, z]; four corners of its own,
  // indexed), wound to face out (the direction o), its colour and paint.
  const quad = (a, b, c, d, o, cl, pa) => {
    // The normal by the diagonals: the hole's floor is a fan, d = a.
    va.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
    vb.set(d[0] - b[0], d[1] - b[1], d[2] - b[2]);
    vn.crossVectors(va, vb).normalize();
    let Q = [a, b, c, d];
    if (vn.x * o[0] + vn.y * o[1] + vn.z * o[2] < 0) {
      Q = [a, d, c, b];
      vn.negate();
    }
    const base = pos.length / 3;
    for (const q of Q) {
      pos.push(...q);
      nor.push(vn.x, vn.y, vn.z);
      col.push(cl.r, cl.g, cl.b);
      pnt.push(pa);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  const at = (cx, r, y, k) => {
    const a = (k + 0.5) * 2 * Math.PI / TYRE_N;
    return [cx + r * Math.sin(a), y, r * Math.cos(a)];
  };
  for (const cx of [-0.28, 0.28]) {
    for (let tl = 0; tl < 4; tl++) {
      const y0 = tl * TYRE_H;
      const ym = y0 + TYRE_H / 2;
      const y1 = y0 + TYRE_H;
      const cl = RUBBER[(tl + (cx > 0 ? 2 : 0)) % RUBBER.length];
      for (let k = 0; k < TYRE_N; k++) {
        // Facet k + 1 faces angle an.
        const an = (k + 1) * 2 * Math.PI / TYRE_N;
        const o = [Math.sin(an), 0, Math.cos(an)];
        const pa = o[2] > 0.6 ? 1 : 0;
        quad(
            at(cx, TYRE_R[0], y0, k), at(cx, TYRE_R[0], y0, k + 1),
            at(cx, TYRE_R[1], ym, k + 1), at(cx, TYRE_R[1], ym, k),
            [o[0], -0.5, o[2]], cl, pa);
        quad(
            at(cx, TYRE_R[1], ym, k), at(cx, TYRE_R[1], ym, k + 1),
            at(cx, TYRE_R[0], y1, k + 1), at(cx, TYRE_R[0], y1, k),
            [o[0], 0.5, o[2]], cl, pa);
        // The top: the tyre's flank round its hole, the hole's wall and its
        // dark floor.
        if (tl === 3) {
          const yh = y1 - 0.1;
          quad(
              at(cx, TYRE_R[0], y1, k), at(cx, TYRE_R[0], y1, k + 1),
              at(cx, TYRE_HOLE, y1, k + 1), at(cx, TYRE_HOLE, y1, k), [0, 1, 0],
              cl, 0);
          quad(
              at(cx, TYRE_HOLE, y1, k), at(cx, TYRE_HOLE, y1, k + 1),
              at(cx, TYRE_HOLE, yh, k + 1), at(cx, TYRE_HOLE, yh, k),
              [-o[0], 0, -o[2]], RUBBER_HOLE, 0);
          quad(
              [cx, yh, 0], at(cx, TYRE_HOLE, yh, k),
              at(cx, TYRE_HOLE, yh, k + 1), [cx, yh, 0], [0, 1, 0], RUBBER_HOLE,
              0);
        }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aPaint', new THREE.Float32BufferAttribute(pnt, 1));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}
// The tyres' material: the vertex colour (the rubber), and on the painted
// facets (aPaint) the instance's colour in its place.
function tyreMat() {
  const m =
      new THREE.MeshStandardMaterial({vertexColors: true, roughness: 0.92});
  m.onBeforeCompile = (sh) => {
    sh.vertexShader =
        sh.vertexShader
            .replace(
                '#include <common>',
                '#include <common>\nattribute float aPaint;')
            .replace(
                '#include <color_vertex>',
                'vColor = color;\n#ifdef USE_INSTANCING_COLOR\n\tvColor = mix(vColor, instanceColor, aPaint);\n#endif');
  };
  m.customProgramCacheKey = () => 'psTyre';
  return m;
}
// The paint on the stacks, by look (every second stack, the two colours in
// turn): Capo Vento white and blue, Mesa Roja red and white, the forest (the
// Waldring, its Motard) green and white.
const TYRE_PAINT = {
  coast: ['#e9e5dc', '#2c5fa6'],
  canyon: ['#b3302a', '#e9e5dc'],
  forest: ['#2f6a3b', '#e9e5dc'],
  downs: ['#e9e5dc', '#c23a26'],
};

// ---------------------------------------- Ad boards (the circuits)

// Invented local firms only: no real company, product, circuit or sponsor.
// By look: n the name, s the line under it, bg / fg / ac background,
// lettering, accent, logo one of the shapes of adLogo.
const ADS = {
  downs: [
    {
      n: 'BRAMBLEWICK',
      s: 'CIDER · PRESSED HERE',
      bg: '#7a1f2b',
      fg: '#fbeed3',
      ac: '#e7a83b',
      logo: 'hop',
    },
    {
      n: 'TUPPER & EWE',
      s: 'WOOL · JUMPERS · SOCKS',
      bg: '#f1ead9',
      fg: '#28483a',
      ac: '#c98f3a',
      logo: 'sun',
    },
    {
      n: 'OLD SAILS',
      s: 'STONE-GROUND FLOUR',
      bg: '#264a6b',
      fg: '#ffffff',
      ac: '#f0c95a',
      logo: 'star',
    },
    {
      n: 'PUDDLEFORD',
      s: 'TYRES · BRAKES · TEA',
      bg: '#f2c230',
      fg: '#1a1a1a',
      ac: '#ffffff',
      logo: 'tyre',
    },
    {
      n: 'MUCKLE TOR',
      s: 'CHEDDAR',
      bg: '#e8892b',
      fg: '#fff6e2',
      ac: '#5a2c12',
      logo: 'mountain',
    },
  ],
  coast: [
    {
      n: 'OLIO BRUSCALI',
      s: 'FRANTOIO · EXTRAVERGINE',
      bg: '#45602c',
      fg: '#f3ead2',
      ac: '#c9b25a',
      logo: 'olive',
    },
    {
      n: 'MAREVIA',
      s: 'TRAGHETTI PER LE ISOLE',
      bg: '#1f3f73',
      fg: '#ffffff',
      ac: '#7fc3e6',
      logo: 'wave',
    },
    {
      n: 'SOLFIORA',
      s: 'CREMA SOLARE',
      bg: '#f4b23c',
      fg: '#3d1d0c',
      ac: '#fff3c4',
      logo: 'sun',
    },
    {
      n: 'IL GRONGO',
      s: 'OSTERIA · PESCE DEL PORTO',
      bg: '#f3efe6',
      fg: '#1f4d7a',
      ac: '#c8452f',
      logo: 'fish',
    },
    {
      n: 'GIRAVENTO',
      s: 'NOLEGGIO SCOOTER',
      bg: '#1f8a86',
      fg: '#ffffff',
      ac: '#ffd36b',
      logo: 'scooter',
    },
    {
      n: 'ORSOLINA',
      s: 'LIMONCELLO DELLA COSTA',
      bg: '#f7dd4a',
      fg: '#2e5a2a',
      ac: '#ffffff',
      logo: 'lemon',
    },
  ],
  canyon: [
    {
      n: 'LAGARTIJA AZUL',
      s: 'MOTEL · POOL · VACANCY',
      bg: '#2a8c8c',
      fg: '#fff5df',
      ac: '#f05a3c',
      logo: 'star',
    },
    {
      n: 'BUITRE GAS',
      s: 'GASOLINA · DIESEL · 24 H',
      bg: '#c23a26',
      fg: '#ffffff',
      ac: '#ffd24a',
      logo: 'drop',
    },
    {
      n: 'FUEGO LENTO',
      s: 'SALSA PICANTE',
      bg: '#1d1a18',
      fg: '#f2552c',
      ac: '#f6c34a',
      logo: 'chili',
    },
    {
      n: 'SAGUARITO',
      s: 'BEEF JERKY · CECINA',
      bg: '#e9d3a6',
      fg: '#6b2c1a',
      ac: '#3f6a3a',
      logo: 'cactus',
    },
    {
      n: 'SIETE SOLES',
      s: 'LLANTERA · TIRE SHOP',
      bg: '#f2c230',
      fg: '#1a1a1a',
      ac: '#ffffff',
      logo: 'tyre',
    },
  ],
  forest: [
    {
      n: 'FICHTLMOOS',
      s: 'SÄGEWERK · BAUHOLZ',
      bg: '#6b4426',
      fg: '#f3e6cc',
      ac: '#d8a85a',
      logo: 'saw',
    },
    {
      n: 'GAMSBÜHL',
      s: 'SENNEREI · BERGKÄSE',
      bg: '#f4f0e4',
      fg: '#2b5a8a',
      ac: '#7aa7d0',
      logo: 'mountain',
    },
    {
      n: 'WIPFELBRÄU',
      s: 'BRAUEREI · HELLES',
      bg: '#1f4a2e',
      fg: '#f2c94c',
      ac: '#9cc25a',
      logo: 'hop',
    },
    {
      n: 'KNORZ',
      s: 'MOTORSÄGEN · FORSTBEDARF',
      bg: '#e8742a',
      fg: '#1d1d1d',
      ac: '#ffffff',
      logo: 'fir',
    },
    {
      n: 'KRUMMHOLZ',
      s: 'BERGBAHN · SOMMER & WINTER',
      bg: '#b8322c',
      fg: '#ffffff',
      ac: '#f3c9c4',
      logo: 'lift',
    },
  ],
};
// A logo, simple shapes in the board's colours, drawn on the 2D context g:
// centred at (x, y), R its radius, f the lettering's colour, a the accent, b
// the ground.
function adLogo(g, kind, x, y, R, f, a, b) {
  const P2 = Math.PI * 2;
  const path = (pts, col) => {
    g.beginPath();
    pts.forEach(
        ([px, py], k) =>
            (k ? g.lineTo(x + px * R, y + py * R) :
                 g.moveTo(x + px * R, y + py * R)));
    g.closePath();
    g.fillStyle = col;
    g.fill();
  };
  const disc = (px, py, r, col) => {
    g.beginPath();
    g.arc(x + px * R, y + py * R, r * R, 0, P2);
    g.fillStyle = col;
    g.fill();
  };
  const oval = (px, py, rx, ry, rot, col) => {
    g.beginPath();
    g.ellipse(x + px * R, y + py * R, rx * R, ry * R, rot, 0, P2);
    g.fillStyle = col;
    g.fill();
  };
  const ring = (r, w, col, px, py) => {
    g.beginPath();
    g.arc(x + (px || 0) * R, y + (py || 0) * R, r * R, 0, P2);
    g.lineWidth = w * R;
    g.strokeStyle = col;
    g.stroke();
  };
  g.save();
  switch (kind) {
    case 'olive':
      oval(-0.15, 0.15, 0.55, 0.38, -0.5, a);
      oval(0.45, -0.45, 0.42, 0.14, -0.9, f);
      disc(-0.3, 0.02, 0.1, b);
      break;
    case 'wave':
      g.lineWidth = 0.16 * R;
      g.lineCap = 'round';
      for (let k = 0; k < 3; k++) {
        const yy = y + (k - 1) * 0.5 * R;
        g.beginPath();
        g.moveTo(x - 0.9 * R, yy);
        g.quadraticCurveTo(x - 0.45 * R, yy - 0.4 * R, x, yy);
        g.quadraticCurveTo(x + 0.45 * R, yy + 0.4 * R, x + 0.9 * R, yy);
        g.strokeStyle = k === 1 ? a : f;
        g.stroke();
      }
      break;
    case 'sun':
      for (let k = 0; k < 12; k++) {
        const t0 = k / 12 * P2;
        const t1 = t0 + 0.12;
        const t2 = t0 - 0.12;
        path(
            [
              [Math.cos(t1) * 0.55, Math.sin(t1) * 0.55],
              [Math.cos(t0) * 0.98, Math.sin(t0) * 0.98],
              [Math.cos(t2) * 0.55, Math.sin(t2) * 0.55],
            ],
            f);
      }
      disc(0, 0, 0.5, a);
      break;
    case 'fish':
      oval(-0.1, 0, 0.62, 0.36, 0, f);
      path([[0.45, 0], [0.95, -0.42], [0.95, 0.42]], a);
      disc(-0.42, -0.08, 0.08, b);
      break;
    case 'scooter':
      ring(0.22, 0.12, f, -0.58, 0.5);
      ring(0.22, 0.12, f, 0.58, 0.5);
      path(
          [
            [-0.85, 0.3],
            [-0.85, 0.05],
            [-0.2, 0.05],
            [0.25, -0.2],
            [0.45, -0.75],
            [0.6, -0.75],
            [0.5, -0.15],
            [0.85, 0.3],
          ],
          a);
      disc(-0.5, -0.12, 0.2, f);
      break;
    case 'lemon':
      oval(0, 0.1, 0.62, 0.42, -0.3, a === '#ffffff' ? '#f3c623' : a);
      disc(-0.6, 0.28, 0.1, a === '#ffffff' ? '#f3c623' : a);
      disc(0.6, -0.08, 0.1, a === '#ffffff' ? '#f3c623' : a);
      oval(0.3, -0.55, 0.36, 0.13, -0.5, f);
      break;
    case 'star': {
      const pts = [];
      for (let k = 0; k < 10; k++) {
        const t0 = -Math.PI / 2 + k / 10 * P2;
        const r = k % 2 ? 0.42 : 0.98;
        pts.push([Math.cos(t0) * r, Math.sin(t0) * r]);
      }
      path(pts, a);
      break;
    }
    case 'drop': {
      g.beginPath();
      g.moveTo(x, y - 0.95 * R);
      g.quadraticCurveTo(
          x + 0.75 * R, y + 0.05 * R, x + 0.58 * R, y + 0.42 * R);
      g.arc(x, y + 0.3 * R, 0.6 * R, 0.2, Math.PI - 0.2);
      g.quadraticCurveTo(x - 0.75 * R, y + 0.05 * R, x, y - 0.95 * R);
      g.fillStyle = a;
      g.fill();
      break;
    }
    case 'chili':
      g.lineCap = 'round';
      g.beginPath();
      g.arc(x - 0.6 * R, y - 0.5 * R, 1.1 * R, 0.15, 1.2);
      g.lineWidth = 0.36 * R;
      g.strokeStyle = f;
      g.stroke();
      g.beginPath();
      g.moveTo(x + 0.42 * R, y - 0.38 * R);
      g.lineTo(x + 0.6 * R, y - 0.85 * R);
      g.lineWidth = 0.14 * R;
      g.strokeStyle = a;
      g.stroke();
      break;
    case 'cactus':
      g.fillStyle = a;
      g.fillRect(x - 0.16 * R, y - 0.9 * R, 0.32 * R, 1.8 * R);
      g.fillRect(x - 0.7 * R, y - 0.1 * R, 0.6 * R, 0.26 * R);
      g.fillRect(x - 0.7 * R, y - 0.6 * R, 0.24 * R, 0.6 * R);
      g.fillRect(x + 0.1 * R, y + 0.15 * R, 0.6 * R, 0.24 * R);
      g.fillRect(x + 0.46 * R, y - 0.4 * R, 0.24 * R, 0.7 * R);
      break;
    case 'tyre':
      ring(0.72, 0.36, f);
      ring(0.28, 0.12, f);
      for (let k = 0; k < 12; k++) {
        const t0 = k / 12 * P2;
        disc(Math.cos(t0) * 0.72, Math.sin(t0) * 0.72, 0.07, b);
      }
      break;
    case 'saw': {
      const pts = [];
      for (let k = 0; k < 32; k++) {
        const t0 = k / 32 * P2;
        const r = k % 2 ? 0.78 : 0.98;
        pts.push([Math.cos(t0) * r, Math.sin(t0) * r]);
      }
      path(pts, a);
      disc(0, 0, 0.2, b);
      break;
    }
    case 'mountain':
      path([[-1, 0.8], [-0.2, -0.8], [0.25, 0.05], [0.5, -0.35], [1, 0.8]], f);
      path([[-0.47, -0.25], [-0.2, -0.8], [0.07, -0.25]], a);
      break;
    case 'hop':
      for (let k = 0; k < 4; k++) {
        const w = 0.62 - k * 0.12;
        oval(0, 0.6 - k * 0.42, w, 0.26, 0, k % 2 ? f : a);
      }
      oval(0.25, -0.9, 0.3, 0.1, -0.4, f);
      break;
    case 'fir':
      path([[0, -1], [0.55, -0.2], [-0.55, -0.2]], f);
      path([[0, -0.55], [0.75, 0.45], [-0.75, 0.45]], f);
      g.fillStyle = f;
      g.fillRect(x - 0.12 * R, y + 0.45 * R, 0.24 * R, 0.45 * R);
      break;
    case 'lift':
      path([[-1, 0.9], [0.1, -0.6], [1, 0.9]], a);
      path([[-0.25, -0.12], [0.1, -0.6], [0.45, -0.12]], f);
      g.beginPath();
      g.moveTo(x - 1 * R, y - 0.95 * R);
      g.lineTo(x + 1 * R, y - 0.15 * R);
      g.lineWidth = 0.08 * R;
      g.strokeStyle = f;
      g.stroke();
      g.fillStyle = f;
      g.fillRect(x + 0.1 * R, y - 0.5 * R, 0.36 * R, 0.3 * R);
      break;
  }
  g.restore();
}
// The boards' atlas, one per world: 2048 x 1024, cells of 512 x 128 (a
// board of 3.7 x 0.9 m), 4 across and 8 down. Brand k in cells 2k (its
// colours) and 2k + 1 (lettering and ground swapped); the last cell is the
// boards' plain grey back and edges. Mipmapped, with the renderer's full
// anisotropy, so a board still reads at a grazing angle 50 m on.
// adAtlas returns { tex, uv(cell) -> [u0, v0, u1, v1] }.
const AD_COLS = 4;
const AD_ROWS = 8;
const AD_CW = 512;
const AD_CH = 128;
const AD_BACK = AD_COLS * AD_ROWS - 1;
const AD_FONT =
    '"Avenir Next Condensed", "Arial Narrow", "Roboto Condensed", "Helvetica Neue", Arial, sans-serif';
function adAtlas(brands, aniso) {
  const tex = W.canvasTex(AD_COLS * AD_CW, AD_ROWS * AD_CH, (g) => {
    const fit = (txt, x, y, maxW) => {
      const w = g.measureText(txt).width;
      const sx = w > maxW ? maxW / w : 1;
      g.save();
      g.translate(x, y);
      g.scale(sx, 1);
      g.fillText(txt, 0, 0);
      g.restore();
    };
    brands.forEach((b, k) => [0, 1].forEach((inv) => {
      const c = 2 * k + inv;
      const x0 = (c % AD_COLS) * AD_CW;
      const y0 = Math.floor(c / AD_COLS) * AD_CH;
      const bg = inv ? b.fg : b.bg;
      const fg = inv ? b.bg : b.fg;
      g.fillStyle = bg;
      g.fillRect(x0, y0, AD_CW, AD_CH);
      // An accent stripe along the foot.
      g.fillStyle = b.ac;
      g.fillRect(x0, y0 + AD_CH - 12, AD_CW, 12);
      adLogo(g, b.logo, x0 + 66, y0 + 58, 44, fg, b.ac, bg);
      g.fillStyle = fg;
      g.textAlign = 'left';
      g.textBaseline = 'middle';
      g.font = '800 70px ' + AD_FONT;
      fit(b.n, x0 + 128, y0 + 46, AD_CW - 128 - 20);
      g.font = '700 25px ' + AD_FONT;
      fit(b.s, x0 + 130, y0 + 94, AD_CW - 130 - 20);
    }));
    const x0 = (AD_BACK % AD_COLS) * AD_CW;
    const y0 = Math.floor(AD_BACK / AD_COLS) * AD_CH;
    g.fillStyle = '#7c8086';
    g.fillRect(x0, y0, AD_CW, AD_CH);
    g.fillStyle = '#6c7076';
    g.fillRect(x0, y0 + 60, AD_CW, 8);
  }, aniso);
  // 2 texels in from a cell's edge, so the neighbour's colour does not bleed
  // in close up.
  const e = 2;
  const uv = (c) => {
    const col = c % AD_COLS;
    const row = Math.floor(c / AD_COLS);
    return [
      (col * AD_CW + e) / (AD_COLS * AD_CW),
      1 - ((row + 1) * AD_CH - e) / (AD_ROWS * AD_CH),
      ((col + 1) * AD_CW - e) / (AD_COLS * AD_CW),
      1 - (row * AD_CH + e) / (AD_ROWS * AD_CH),
    ];
  };
  return {tex, uv};
}

// ================================ A real road's roadside and race dressing.

// A corner turning this far or more is a hairpin.
const HAIRPIN = 120 * Math.PI / 180;
/**
 * Dresses a real road's roadside, all by rule from the baked data (nothing
 * hand-placed), with random numbers of its own:
 *
 * - edges, by the baked type: rail (0) is drawn with the guardrails; bales
 *   (1) two high along the barrier line; rock (3) a rock face along the cut
 *   (below); bank (4), house (5) and the open verge (6) get nothing: the
 *   ground, the house or the tree line is the edge there.
 * - furniture: delineators every 50 m on the open verge, a kilometre stone
 *   every kilometre on the right, red and white chevron boards along the
 *   outside of every corner tighter than 40 m, a curve sign 80 m before
 *   every hairpin, a marshal post with its flags at every 3rd hairpin.
 * - data: the parking bays and the houses of the world file
 *   (js/realworld.js).
 *
 * Small things in few draw calls: one instanced mesh per kind for the whole
 * road (never culled, a few hundred instances).
 * @param {!Object} o { sc, t, surf, RW, hw, KW, tm, wet (after the rain),
 *     inst (instChunks0), cover(x, z) (nothing else grows on that 1 m
 *     cell), noTree, ckey }.
 * @return {!Object} info: what was placed and moved, kept as the world's
 *     dressInfo (wide, moved, dropped, mounted, marshalMoved, counts per
 *     kind, ms).
 */
function realDressing(o) {
  const {sc, t, surf, RW, hw, tm, noTree, ckey} = o;
  const N = t.n;
  const ds = t.ds;
  const dr = AX.RNG(20261125);
  const info = {};
  const T0 = performance.now();
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const pv = new THREE.Vector3();
  const sv = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0);
  const sgn = (s) => (s ? 1 : -1);
  const at =
      (i, s,
       d) => [t.px[i] + t.nx[i] * sgn(s) * d, t.pz[i] + t.nz[i] * sgn(s) * d];
  const gy = (i, s, d) => t.groundAt(i, sgn(s) * d);
  // Which bar side is on the traffic's right at sample i (x east, z south:
  // the right of heading (cos, sin) is (-sin, cos)).
  const right = (i) => (
      -Math.sin(t.yaw[i]) * t.nx[i] + Math.cos(t.yaw[i]) * t.nz[i] > 0 ? 1 : 0);
  // The turn that faces a board toward the road from side s (its local +z),
  // and the one that faces it back down the road.
  const toRoad = (i, s) => Math.atan2(-sgn(s) * t.nx[i], -sgn(s) * t.nz[i]);
  const toTraffic = (i) => Math.atan2(-Math.cos(t.yaw[i]), -Math.sin(t.yaw[i]));
  // One instanced mesh for the whole road: items [x, y, z, ry, sx, sy, sz];
  // tint: random numbers for a light grey tint each.
  const tc = new THREE.Color();
  const inst = (geo, mat, L, name, cast, tint) => {
    if (!L.length) return 0;
    const im = new THREE.InstancedMesh(geo, mat, L.length);
    L.forEach(([x, y, z, ry, sx, sy, sz], k) => {
      q.setFromAxisAngle(UP, ry);
      sv.set(sx || 1, sy || sx || 1, sz || sx || 1);
      m4.compose(pv.set(x, y, z), q, sv);
      im.setMatrixAt(k, m4);
      if (tint) im.setColorAt(k, tc.setHSL(0, 0, 0.88 + tint() * 0.2));
    });
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.castShadow = cast !== false;
    im.receiveShadow = true;
    im.frustumCulled = false;
    im.name = name;
    sc.add(im);
    return L.length;
  };
  const coverDisc = (x, z, r, set) => {
    for (let a = Math.floor(x - r); a <= x + r; a++) {
      for (let b = Math.floor(z - r); b <= z + r; b++) {
        if (Math.hypot(a + 0.5 - x, b + 0.5 - z) <= r + 0.71) {
          if (set) {
            set.add(ckey(a + 0.5, b + 0.5));
          } else {
            o.cover(a + 0.5, b + 0.5);
          }
        }
      }
    }
  };
  // Where a board, sign or stone stands on side s at sample i: never on the
  // rideable verge, where a bike would pass through it, but just past its
  // end (an open verge) or just behind the barrier line (behind a row of
  // bales: past it). Only where the open verge is wider than WIDE [m] past
  // the asphalt (an open meadow, a parking bay) it stands off the asphalt's
  // edge as on a real road, and is listed (info.wide).
  const WIDE = 6;
  const behind = (i, s) => t.bar[s][i] +
      (t.barType[s][i] === 1     ? 0.9 :
           t.barType[s][i] === 6 ? 0.3 :
                                   0.4);
  const isWide = (i, s) => t.barType[s][i] === 6 && t.bar[s][i] - hw > WIDE;
  // Where the kilometre stones stand, so a moved sign does not land on one.
  const kmAt = [];
  info.wide = [];
  info.moved = [];
  info.dropped = [];
  info.mounted = [];
  info.marshalMoved = [];
  const furnD = (i, s, off, kind) => {
    if (!isWide(i, s)) return behind(i, s);
    info.wide.push([kind, i, s, +t.bar[s][i].toFixed(1)]);
    return hw + off;
  };
  // Nothing of it stands on a parking bay or its access apron (their
  // outlines as drawn), nor within r metres of one.
  const bays = RW.parkingOutlines ? RW.parkingOutlines(t).map(({O}) => {
    let x0 = 1e9;
    let x1 = -1e9;
    let z0 = 1e9;
    let z1 = -1e9;
    for (const [x, z] of O) {
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      z0 = Math.min(z0, z);
      z1 = Math.max(z1, z);
    }
    return {O, x0, x1, z0, z1};
  }) :
                                    [];
  const inBay = (x, z, r) => bays.some(({O, x0, x1, z0, z1}) => {
    if (x < x0 - r || x > x1 + r || z < z0 - r || z > z1 + r) return false;
    let o = false;
    let e = 1e9;
    for (let a = 0, b = O.length - 1; a < O.length; b = a++) {
      const [ax, az] = O[b];
      const [bx, bz] = O[a];
      if ((az > z) !== (bz > z) && x < ax + (bx - ax) * (z - az) / (bz - az)) {
        o = !o;
      }
      const dx = bx - ax;
      const dz = bz - az;
      const L2 = dx * dx + dz * dz || 1;
      const u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2));
      e = Math.min(e, Math.hypot(ax + dx * u - x, az + dz * u - z));
    }
    return o || e < r;
  });
  // A stone or sign that would stand on a bay moves on down the road (up to
  // 20 m) until it is clear of it.
  const clearOfBays = (i, s, dOf) => {
    for (let k = 0; k <= 20; k++) {
      const j = Math.min(N - 1, i + k);
      const [x, z] = at(j, s, dOf(j));
      if (!inBay(x, z, 0.6)) return j;
    }
    return i;
  };
  // A board, sign or stone would stand in or behind a retaining wall (2) or
  // rock face (3) wherever one lies on its side within 2 m (and its end
  // pier) along the road of its sample: at the barrier line is the wall's
  // cap and the bank behind it, and the post and the board's corners would
  // sink into them.
  // - blocked(i, s): such a run there.
  // - place(i, s, dOf, maxK, ok): where the thing goes instead. The sample
  //   and side it had if clear, else the nearest sample (towards where it
  //   was set first, the other way next, up to maxK samples) with a side
  //   (the one it had first, then the other) that is clear of walls, rock
  //   and bays (and of ok(j), if given); null: leave it out.
  // FOOT: 2 m, and the 2 more samples a wall's end pier reaches past its
  // last row.
  const FOOT = Math.ceil(2 / ds) + 2;
  const blocked = (i, s) => {
    for (let k = -FOOT; k <= FOOT; k++) {
      const b = t.barType[s][Math.max(0, Math.min(N - 1, i + k))];
      if (b === 2 || b === 3) return true;
    }
    return false;
  };
  const place = (i, s, dOf, maxK, ok) => {
    const clear = (j, sd) => {
      if (j < 2 || j > N - 3 || blocked(j, sd) || (ok && !ok(j, sd))) {
        return false;
      }
      const [x, z] = at(j, sd, dOf(j, sd));
      return !inBay(x, z, 0.6);
    };
    if (clear(i, s)) return [i, s];
    for (let k = 1; k <= maxK; k++) {
      for (const j of [i + k, i - k]) {
        for (const sd of [s, 1 - s]) {
          if (clear(j, sd)) return [j, sd];
        }
      }
    }
    return null;
  };

  // ---- Bales (type 1): two high along the barrier line, their inner face
  // on it.
  {
    const list = [];
    for (let s = 0; s < 2; s++) {
      let acc = 0;
      let x0 = null;
      let z0 = null;
      for (let i = 0; i < N; i++) {
        if (t.barType[s][i] !== 1) {
          x0 = null;
          acc = 0;
          continue;
        }
        const d = t.bar[s][i] + 0.27;
        const [x, z] = at(i, s, d);
        if (x0 !== null) acc += Math.hypot(x - x0, z - z0);
        x0 = x;
        z0 = z;
        if (acc !== 0 && acc < BALE_L + 0.04) continue;
        acc = 0;
        const y = gy(i, s, d);
        const ry = -t.yaw[i] + (dr() - 0.5) * 0.06;
        list.push([x, y, z, ry, 1]);
        if (dr() < 0.92) {
          list.push([
            x + (dr() - 0.5) * 0.06,
            y + 0.42,
            z + (dr() - 0.5) * 0.06,
            ry + (dr() - 0.5) * 0.08,
            1,
          ]);
        }
      }
    }
    info.bales = inst(
        baleGeometry(),
        new THREE.MeshStandardMaterial({vertexColors: true, roughness: 1}),
        list, 'psBale', true, dr);
  }
  // ---- No tree stands against a valley wall (a parapet, wallHold 0): none
  // within 1.5 m behind it, where its crown would sit on the wall.
  for (let s = 0; s < 2; s++) {
    for (let i = 0; i < N; i++) {
      if (t.barType[s][i] === 2 && !t.wallHold[s][i]) {
        for (const L of [0, 0.75, 1.5]) {
          const [x, z] = at(i, s, t.bar[s][i] + L);
          coverDisc(x, z, 1, noTree);
        }
      }
    }
  }
  // ---- Rock (type 3): the cut itself as a rock face, layered limestone in
  // the low-poly style, from the foot just behind the barrier line up to the
  // top of the cut, fitted to the ground as drawn (RW.drawnAt: the drape or
  // the corridor grid, whichever is on top).
  //
  // Per sample of a rock run a row across it: the drawn ground's profile
  // behind the foot (every STEP out to REACH) gives the top of the cut
  // (where the ground, having risen, flattens to SLOPE) and d(h), how far
  // out the ground first reaches height h. The face rises in J ledged layers
  // of one height for the whole run (the bedding runs along the road; a
  // lower cut has fewer of them): each layer a near-vertical front, set back
  // at the ledge above it. Blocks of 2.5-4.5 m along the road stand out a
  // little each, the joints between them set back and darker; the
  // undersides of the ledges darker too. Physics is unchanged: the bike
  // stops at the barrier line.
  //
  // Rock only shows where the ground is a cut, from its foot up: where the
  // hillside over a metre of height is gentler than about 40 degrees (a
  // grassy slope, the rounded top of the cut) the face lies BURY behind and
  // under the ground there, and so does all of it above, so the grass is the
  // edge and the rock dies into it. Over its last TAPER metres at either end
  // of a run all of it sinks into the hillside (against a wall's pier only
  // what rises above the wall), so no run ends as an open shell or a
  // staircase up a slope. Where it shows it stands CLEAR in front of the
  // hillside at every point of its surface (rows, between them, across
  // them), so the ground never pokes through and is never close enough
  // behind it to draw through it. Its front faces the road on both sides.
  // Over the top it tucks into the hillside.
  //
  // Where the survey saw rockfall netting (rockNet) a dark net lies on the
  // face where it shows (3 cm off its surface, its own triangles), with
  // posts along its top; a few fallen stones lie at the foot, behind the
  // barrier line. Nothing grows on the rock that shows, and no tree stands
  // on it or within TREE metres behind its top.
  {
    const FOOT = 0.55;
    const REACH = 14;
    const STEP = 0.25;
    const SLOPE = 0.55;
    const CLEAR = 0.2;
    const BURY = 0.35;
    const LAYER = 1.3;
    const CHUNK = 120;
    const TAPER = 4;
    const TAPER_WALL = 3;
    const TREE = 2.5;
    // TOP_AHEAD: for the cut's top, below; a ledge narrower than LEDGE is
    // closed.
    const TOP_AHEAD = 2;
    const LEDGE = 0.45;
    const faceMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 1,
      metalness: 0,
      flatShading: true,
      side: THREE.DoubleSide,
    });
    // The face is the cut's ground's stone: the ground's grain on it
    // (STONE_GRAIN_FACE, centred on 1, so in the low sun a face keeps its
    // own colour, the netted cliffs included). Its colour is its vertex
    // colours' (P.rock to P.rockLight per block), taken once.
    //
    // The sky's light (the hemisphere light: lavender from above, the warm
    // dark of the ground from below) reaches it as it reaches a face: its
    // facets tilted up or down between the layers (a ledge, the lean of a
    // layer, the underside of one standing out) take it as if their
    // normal's up part were held to HEMI_UP. Not the plain hemisphere light:
    // in the shade, where nothing but that light falls, the facets took the
    // full sky or the full ground, stripes of blue-white or brown between
    // the faces, and the layers read as seams. (Only the up part matters to
    // that light: worked out from it directly.)
    //
    // And in the shade a face is pale limestone, not a dark purple slab:
    // where the sun's light on it is weak next to the sky's (direct /
    // indirect under HEMI_SUN[1]) the sky's share is lifted, up to HEMI_LIFT
    // where no sun falls (a little more in red than in blue: the sky's
    // lavender, lifted evenly, turned the grey stone mauve). In the sun (the
    // ratio over HEMI_SUN[1]) nothing changes. The lift is a function of the
    // light on the pixel alone, never of time, and a face never gets darker
    // as more sun falls on it (the lift falls more slowly than the sun's
    // light grows).
    const HEMI_UP = 0.25;
    const HEMI_LIFT = [1.5, 1.47, 1.32];
    const HEMI_SUN = [0.3, 1.5];
    const HEMI =
        'irradiance += getHemisphereLightIrradiance( hemisphereLights[ i ], geometry );';
    // The sun reaches a point of the face only where the hillside does not
    // stand between them (aSun, per vertex, from the drawn ground: below).
    // Why not the shadow map alone: the face casts its own shadow, but the
    // shadow map's depth bias (-0.0003 over its 500 m: 15 cm along the
    // light) lets the sun through wherever the rock that shades a facet lies
    // within 15 cm of it along the ray. That is every inside corner of a
    // face in the shade whose facet turns toward the low sun (a ledge's top,
    // N.L about 0.2; a block's side at a joint): a strip a few centimetres
    // wide along the edge, lit as the sunlit cliffs are, which reads from
    // the road as a pale tan rim along the layers. Where the hillside behind
    // already hides the sun from a vertex, its direct light is taken out
    // (shadow and aSun: the darker wins); where the cliff faces the sun aSun
    // is 1 and the shadow map alone decides.
    const SUN_DIR = [0.05, 0.15, 0.3, 0.5, 0.75, 1, 1.5, 2, 3, 4, 6, 8, 11];
    const SUN_PEN = 0.25;
    const RE_DIR =
        'RE_Direct( directLight, geometry, material, reflectedLight );';
    faceMat.onBeforeCompile = (sh) => {
      sh.vertexShader =
          sh.vertexShader
              .replace(
                  '#include <common>',
                  '#include <common>\nvarying vec3 vStoneW; attribute float aSun; varying float vPsSun;')
              .replace(
                  '#include <begin_vertex>',
                  '#include <begin_vertex>\nvStoneW = (modelMatrix * vec4(transformed, 1.0)).xyz; vPsSun = aSun;');
      let lfb = THREE.ShaderChunk.lights_fragment_begin;
      if (lfb.split(HEMI).length !== 2) {
        console.warn(
            'passstyle: hemisphere light line not found, the rock faces take the full sky');
      }
      const kd = lfb.indexOf(RE_DIR, lfb.indexOf('NUM_DIR_LIGHTS > 0'));
      if (kd < 0) {
        console.warn(
            'passstyle: directional light line not found, the rock faces keep the sun where the hillside hides it');
      } else {
        lfb = lfb.slice(0, kd) +
            'directLight.color *= vPsSun;      // (Task 8g: the hillside hides the sun)\n\t\t' +
            lfb.slice(kd);
      }
      sh.fragmentShader =
          sh.fragmentShader
              .replace(
                  '#include <common>',
                  '#include <common>\nvarying vec3 vStoneW; varying float vPsSun;\n' +
                      GLSL_NOISE)
              .replace(
                  '#include <color_fragment>',
                  `#include <color_fragment>
          {
            vec2 nq = ${
                      STONE_NQ(
                          'vStoneW')}; float fw = max(length(dFdx(vStoneW)), length(dFdy(vStoneW)));
            diffuseColor.rgb *= ${STONE_GRAIN_FACE};
          }`)
              .replace(
                  '#include <lights_fragment_begin>',
                  lfb.replace(
                      HEMI,
                      `{
            float psCy = clamp(dot(geometry.normal, hemisphereLights[ i ].direction), -${
                          HEMI_UP.toFixed(2)}, ${HEMI_UP.toFixed(2)});
            vec3 psHi = mix(hemisphereLights[ i ].groundColor, hemisphereLights[ i ].skyColor, 0.5 * psCy + 0.5);
            #ifndef PHYSICALLY_CORRECT_LIGHTS
              psHi *= PI;
            #endif
            irradiance += psHi;
          }`))
              .replace(
                  '#include <lights_fragment_end>',
                  `#include <lights_fragment_end>
          {
            float psD = dot(reflectedLight.directDiffuse, vec3(0.2126, 0.7152, 0.0722)), psI = dot(reflectedLight.indirectDiffuse, vec3(0.2126, 0.7152, 0.0722));
            reflectedLight.indirectDiffuse *= mix(${
                      v3a(HEMI_LIFT)}, vec3(1.0), smoothstep(${
                      HEMI_SUN[0].toFixed(2)}, ${
                      HEMI_SUN[1].toFixed(2)}, psD / max(psI, 1e-5)));
          }`);
    };
    faceMat.customProgramCacheKey = () => 'ps-stoneface';
    const netTex = (() => {
      const c = document.createElement('canvas');
      c.width = c.height = 64;
      const g = c.getContext('2d');
      g.strokeStyle = '#fff';
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(64, 64);
      g.moveTo(64, 0);
      g.lineTo(0, 64);
      g.stroke();
      const tx = new THREE.CanvasTexture(c);
      tx.wrapS = tx.wrapT = THREE.RepeatWrapping;
      return tx;
    })();
    // No specular: thin wires catching the low sun read white. Drawn a
    // little in front of the face it lies on (polygonOffset).
    const netMat = new THREE.MeshLambertMaterial({
      map: netTex,
      color: 0x121315,
      alphaTest: 0.45,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -4,
    });
    const posts = [];
    const falls = [];
    const fallG = rockGeometry(dr);
    const tcol = new THREE.Color();
    // After the rain the face is wet stone, as the cut's ground beside it
    // (the terrain shader's wetC) and the walls.
    const wetT = (c) => {
      if (o.wet) c.copy(wetJS(c, WET.stone));
    };
    info.rock = 0;
    info.rockRows = 0;
    info.rockNets = 0;
    info.rockBuried = 0;
    info.rockSunV = 0;
    info.rockSunHid = 0;
    const ground =
        RW.drawnAt ? (x, z, i) => RW.drawnAt(x, z, i) : (x, z) => surf(x, z).y;
    // Per side and sample of a rock run: how far out its cut reaches (its top
    // + CUT_PAST) and how much of it is rock along the road (easing in over
    // the run's first and last metres); 0 off the runs. The ground there is
    // rock (below).
    const CUT_PAST = 1;
    const cutOut = [new Float32Array(N), new Float32Array(N)];
    const cutE = [new Float32Array(N), new Float32Array(N)];
    for (let s = 0; s < 2; s++) {
      for (let i0 = 0; i0 < N;) {
        if (t.barType[s][i0] !== 3) {
          i0++;
          continue;
        }
        let i1 = i0;
        while (i1 + 1 < N && t.barType[s][i1 + 1] === 3) {
          i1++;
        }
        const run = [];
        for (let i = i0; i <= i1; i++) {
          run.push(i);
        }
        const wall0 = i0 > 0 && t.barType[s][i0 - 1] === 2;
        const wall1 = i1 + 1 < N && t.barType[s][i1 + 1] === 2;
        i0 = i1 + 1;
        if (run.length < 3) continue;
        // Per row: the drawn ground behind its foot as [lateral, height,
        // running max] from just behind the barrier line; the top of the cut
        // and its height over the foot.
        let along = 0;
        const rows = run.map((i, r) => {
          if (r) {
            along += Math.hypot(
                t.px[i] - t.px[run[r - 1]], t.pz[i] - t.pz[run[r - 1]]);
          }
          const bar = t.bar[s][i];
          const Ls = bar + 0.05;
          const L0 = bar + FOOT;
          const prof = [];
          let m = -Infinity;
          for (let d = 0; Ls + d <= L0 + REACH + 1e-6; d += STEP) {
            const [x, z] = at(i, s, Ls + d);
            const y = ground(x, z, i);
            m = Math.max(m, y);
            prof.push([Ls + d, y, m]);
          }
          const k0 = Math.round((L0 - Ls) / STEP);
          const y0 = prof[k0][1];
          let top = prof.length - 1;
          // The top is where the ground flattens for good: a bench (the cut's
          // gentle toe off the verge, a step in the hillside) with the cut
          // climbing on above it over the next TOP_AHEAD metres is not its
          // top. Not the first bench: a row's cut then ended a metre up while
          // the next row's did not, so faces and rock ground came and went
          // row by row, stretched between them.
          for (let k = k0 + 4; k < prof.length; k++) {
            if (!(prof[k][2] - y0 > 0.8 &&
                  (prof[k][1] - prof[k - 4][1]) / (4 * STEP) < SLOPE)) {
              continue;
            }
            const ka =
                Math.min(prof.length - 1, k + Math.round(TOP_AHEAD / STEP));
            // Within a metre of the profile's end: taken as the top.
            if (ka - k >= 4 &&
                (prof[ka][1] - prof[k][1]) / ((ka - k) * STEP) >= SLOPE) {
              continue;
            }
            top = k;
            break;
          }
          return {
            i,
            bar,
            L0,
            prof,
            y0,
            top,
            H: Math.max(0.3, prof[top][2] - y0),
            along,
          };
        });
        // A row's cut reaches at least as far out as its two neighbours'
        // either way, so one row whose hillside levels off for a few metres
        // does not drop its face to a sliver between two tall ones (the face
        // still shows only where its own ground is steep, below).
        const topL = rows.map((R) => R.prof[R.top][0]);
        rows.forEach((R, r) => {
          let L = topL[r];
          for (let q = Math.max(0, r - 2);
               q <= Math.min(rows.length - 1, r + 2); q++) {
            L = Math.max(L, topL[q]);
          }
          const k = clamp(
              Math.round((L - R.prof[0][0]) / STEP), R.top, R.prof.length - 1);
          R.top = k;
          R.H = Math.max(0.3, R.prof[k][2] - R.y0);
        });
        const total = along;
        const maxH = Math.max(...rows.map((R) => R.H));
        const J = clamp(Math.round(maxH / LAYER), 1, 9);
        const LH = maxH / J;
        const M = 3 * J + 2;
        // Blocks along the road: a joint every 2.5-4.5 m, each block's layers
        // standing out by their own amount.
        let next = 0;
        let blk = null;
        const verts = [];
        const cols = [];
        const show = [];
        const nets = [];
        // Per vertex: where it stands when it shows (Le, ye), where it lies
        // when buried (Lb, yb), and how steep the ground is there.
        const raw = rows.map((R) => {
          const {i, bar, L0, prof, y0, top, H} = R;
          const joint = R.along >= next;
          if (joint) {
            next = R.along + 2.5 + dr() * 2;
            blk = Array.from({length: J}, () => [0.05 + dr() * 0.3, dr()]);
          }
          const d = (h) => {
            for (let k = 0; k <= top; k++) {
              if (prof[k][2] >= h) {
                return k ? prof[k - 1][0] +
                        (prof[k][0] - prof[k - 1][0]) * (h - prof[k - 1][2]) /
                            Math.max(1e-6, prof[k][2] - prof[k - 1][2]) :
                           prof[0][0];
              }
            }
            return prof[top][0];
          };
          const gAt = (L) => {
            const k = clamp((L - prof[0][0]) / STEP, 0, prof.length - 1);
            const k0 = Math.floor(k);
            const k1 = Math.min(k0 + 1, prof.length - 1);
            return prof[k0][1] + (prof[k1][1] - prof[k0][1]) * (k - k0);
          };
          // How steep the ground is round height h: its mean slope over a
          // metre of height there, from the foot or to the top.
          const steep = (h) => {
            const hi = Math.min(y0 + H, Math.max(y0, h - 0.5) + 1);
            const lo = Math.max(y0, hi - 1);
            return hi - lo < 0.2 ? 0 :
                                   (hi - lo) / Math.max(0.02, d(hi) - d(lo));
          };
          const V = [];
          const C = [];
          // The foot: on the drawn ground.
          const Lf = Math.max(bar + 0.05, L0 - 0.12);
          const yf = ground(...at(i, s, Lf), i) - 0.03;
          V.push([Lf, yf, Lf, yf - 0.22, 1, yf]);
          tcol.copy(P.rock).multiplyScalar(0.85 * 0.72);
          wetT(tcol);
          C.push(tcol.r, tcol.g, tcol.b);
          for (let j = 0; j < J; j++) {
            const hb = y0 + Math.min(H, LH * j);
            const ht = y0 + Math.min(H, LH * (j + 1));
            const F = L0 + (d(hb) - L0) * 0.85 - (joint ? -0.3 : blk[j][0]);
            for (const [f, shade] of [[0, 0.72], [0.5, 1], [1, 1.08]]) {
              const h = hb + (ht - hb) * f;
              const dh = d(h);
              const Le = Math.max(
                  bar + 0.05, Math.min(F + (h - hb) * 0.15, dh - CLEAR));
              const ye = Math.max(h, gAt(Le) + 0.02);
              const Lb = dh + BURY;
              const yb = Math.min(h, gAt(Lb)) - 0.25;
              V.push([Le, ye, Lb, yb, smoothstep(0.55, 1.1, steep(h)), h]);
              tcol.copy(P.rock)
                  .lerp(P.rockLight, joint ? 0.1 : blk[j][1])
                  .multiplyScalar(
                      0.85 * (joint ? 0.6 : shade * (0.92 + 0.08 * (j % 2))));
              wetT(tcol);
              C.push(tcol.r, tcol.g, tcol.b);
            }
          }
          // Where a layer stands less than LEDGE in front of or behind the top
          // of the one below, the step between them would be a sliver a few
          // centimetres deep: from the road a thin light seam (sky and low
          // sun from above, warm ground light from below) between two shaded
          // faces, as if the rock were open there. Such a layer starts where
          // the one below ends (a joint, its darker foot); only a real ledge
          // stays.
          for (let j = 1; j < J; j++) {
            if (Math.abs(V[3 * j + 1][0] - V[3 * j][0]) < LEDGE) {
              V[3 * j + 1][0] = V[3 * j][0];
              V[3 * j + 1][1] = V[3 * j][1];
            }
          }
          // Over the top: tucked into the hillside half a metre further out.
          const Lt = Math.max(bar + 0.05, prof[top][0] + 0.5);
          const yt = gAt(Lt) - 0.25;
          V.push([Lt, yt, Lt, yt, 0, yt]);
          tcol.copy(P.rock).multiplyScalar(0.85);
          wetT(tcol);
          C.push(tcol.r, tcol.g, tcol.b);
          cols.push(C);
          // The row's ground, for a face rising out of its toe (below).
          V.d = d;
          V.gAt = gAt;
          return V;
        });
        // Whether each vertex shows: the steepness smoothed over five rows and
        // three vertices (no single row pokes out of the grass), times the
        // ends' taper, at least half; else it lies buried and the face runs
        // into the ground between them. Against a wall's pier only what rises
        // above the wall tapers, eased in over a metre of height centred on
        // the wall's top: the last row shows no higher than the pier
        // (wall top + 0.24), which closes it.
        const wallTop = (j) => t.py[j] + t.wallH[s][j];
        const top0 = wall0 ? wallTop(run[0] - 1) - 0.5 : -1e9;
        const top1 = wall1 ? wallTop(run[run.length - 1] + 1) - 0.5 : -1e9;
        const ends = rows.map(
            (R) =>
                [smoothstep(0, wall0 ? TAPER_WALL : TAPER, R.along),
                 smoothstep(0, wall1 ? TAPER_WALL : TAPER, total - R.along)]);
        rows.forEach((R, r) => {
          const [e0, e1] = ends[r];
          // The rock shows from its foot up as far as it is steep: above a
          // layer laid into the ground none shows again, so no slab of rock
          // hangs out over a grassy band. Below the first layer that shows it
          // may lie in the ground, so a cut whose gentle toe buries its lowest
          // layer still shows its face, rising out of the toe's scree where
          // the cut steepens (else it showed nothing, the next row all).
          const row = [];
          const sh = [];
          let wBelow = 1;
          let shown = false;
          for (let k = 0; k < M; k++) {
            const [Le, ye, Lb, yb, , h] = raw[r][k];
            const wEnd = (1 + (e0 - 1) * smoothstep(top0, top0 + 1, h)) *
                (1 + (e1 - 1) * smoothstep(top1, top1 + 1, h));
            let w = 0;
            let n = 0;
            for (let q = Math.max(0, r - 2);
                 q <= Math.min(rows.length - 1, r + 2); q++) {
              for (let c = Math.max(1, k - 1); c <= Math.min(M - 2, k + 1);
                   c++) {
                w += raw[q][c][4];
                n++;
              }
            }
            w = k === 0     ? 1 :
                k === M - 1 ? 0 :
                              Math.min(wBelow, (w / n) * wEnd);
            if (k && w >= 0.5) shown = true;
            if (k && shown) wBelow = w;
            const on = w >= 0.5;
            row.push(on ? Le : Lb, on ? ye : yb);
            sh.push(on ? 1 : 0);
          }
          // A face rising out of its toe starts ON it: its first vertex that
          // shows stands where the ground reaches its height (CLEAR in front of
          // it), on that ground. Not where its layer stands (F: 15 % of the
          // toe's width and the block's own step out): over a gentle toe that
          // is metres in front of the ground, hanging over the scree with a
          // dark undercut (up to 5.6 m on the Oberjoch). The rest of its layer
          // stands back from there as any layer does (0.15 m per metre up), and
          // nothing above stands out in front of what is below it (an overhang
          // over the toe would hang the same way); each never closer to the
          // ground than CLEAR.
          let k1 = -1;
          for (let k = 1; k < M - 1; k++) {
            if (sh[k]) {
              k1 = k;
              break;
            }
          }
          if (k1 > 1) {
            const V = raw[r];
            const kTop = 3 * Math.floor((k1 - 1) / 3) + 3;
            const h1 = V[k1][5];
            const L1 = Math.max(R.bar + 0.05, V.d(h1) - CLEAR);
            // A layer's foot within LEDGE of the top of the one below closes
            // onto it, as everywhere: its own layer position (V[k][0]) could
            // stand a few centimetres behind the top placed here, a sliver to
            // catch the low sun.
            let Lp = L1;
            let yp = 0;
            for (let k = k1; k < M - 1; k++) {
              const h = V[k][5];
              const dc = V.d(h) - CLEAR;
              const Lw = k <= kTop ? L1 + (h - h1) * 0.15 : V[k][0];
              let Le = k === k1 ?
                  L1 :
                  Math.max(R.bar + 0.05, Math.min(Math.max(Lw, Lp), dc));
              let ye =
                  k === k1 ? V.gAt(Le) + 0.04 : Math.max(h, V.gAt(Le) + 0.02);
              if (k > k1 && k % 3 === 1 && Math.abs(Le - Lp) < LEDGE) {
                Le = Lp;
                ye = yp;
              }
              V[k][0] = Le;
              V[k][1] = ye;
              if (sh[k]) {
                row[k * 2] = Le;
                row[k * 2 + 1] = ye;
              }
              Lp = Le;
              yp = ye;
            }
          }
          verts.push(row);
          show.push(sh);
        });
        // The end taper can bury a row whole next to one that shows to the
        // top. Where the ground past the end comes out over the face's line
        // (a bank, the hillside climbing along the road), the buried row
        // would leave a recess between the face's end and that ground (its
        // own ledge in front of the hillside, set back behind the face): the
        // hill behind the rock seen in a dark slot at its foot. So in the
        // rows the taper buries, a vertex shows after all where the row
        // before it (toward the run's middle) shows it, the foot is on that
        // row's level (not a face stood on a bank) and the drawn ground one
        // sample further on lies over it: the face runs on into that ground,
        // which covers its end.
        for (const dir of [1, -1]) {
          for (let q = 1; q < rows.length; q++) {
            const r = dir > 0 ? q : rows.length - 1 - q;
            const prev = r - dir;
            const R = rows[r];
            if (ends[r][dir > 0 ? 1 : 0] >= 1 ||
                Math.abs(raw[r][0][1] - raw[prev][0][1]) > 0.3) {
              continue;
            }
            const i2 = clamp(R.i + dir, 0, N - 1);
            for (let k = 1; k < M - 1; k++) {
              if (show[r][k]) continue;
              if (!show[prev][k] || (k > 1 && !show[r][k - 1])) break;
              const [Le, ye] = raw[r][k];
              if (!(ground(...at(i2, s, Le), i2) > ye + 0.05)) break;
              show[r][k] = 1;
              verts[r][k * 2] = Le;
              verts[r][k * 2 + 1] = ye;
            }
          }
        }
        rows.forEach((R, r) => {
          const row = verts[r];
          const sh = show[r];
          // The foot shows only under a face that shows: in a row laid into
          // the ground it lies under it too. Left on the ground, its edges to
          // the next row's foot ran straight over a hillside bending between
          // them: past a run's end, where the ground climbs off the barrier
          // line, a dark sliver of rock standing out of the slope.
          if (!sh[1]) {
            sh[0] = 0;
            row[1] = raw[r][0][3];
          }
          cutOut[s][R.i] = R.prof[R.top][0] + CUT_PAST;
          cutE[s][R.i] = smoothstep(-1, 3, Math.min(R.along, total - R.along));
          if (t.rockNet[s][R.i]) nets.push([r, R.along]);
          // A fallen stone now and then at the foot, behind the barrier line.
          if (dr() < 0.1) {
            const k = 0.1 + dr() * 0.08;
            const [x, z] = at(R.i, s, R.bar + 0.32);
            falls.push([x, gy(R.i, s, R.bar + 0.32) - 0.03, z, dr() * 6.28, k]);
          }
          // No grass on the rock that shows (nor on the ground just behind
          // it), no tree on the face or just behind its top.
          for (let k = 1; k < M - 1; k++) {
            if (sh[k]) {
              const [x, z] = at(R.i, s, row[k * 2]);
              coverDisc(x, z, 0.6);
            }
          }
          for (let L = R.bar; L <= verts[r][(M - 1) * 2] + TREE; L += 0.5) {
            const [x, z] = at(R.i, s, L);
            coverDisc(x, z, 1.5, noTree);
          }
        });
        // The face is flat between its vertices: where the hillside bends
        // between them it could still rise through it, or come within a few
        // centimetres behind it (then the depth test lets the grass draw
        // through the rock). Every triangle that shows is checked at its
        // corners, edge middles and centre: the drawn ground under the point
        // stays 3 cm below it, and CLEAR/2 further toward the hillside still
        // under it. Where it does not, the triangle's vertices come out toward
        // the road, 6 cm a time (never in front of the barrier line; up where
        // they cannot), until it holds. Its lowest 30 cm, where it meets the
        // ground, are left out. A triangle buried throughout stays 15 cm under
        // the ground at points no more than 0.5 m apart, the tuck over the top
        // included (a buried row can lie metres off the next: between them the
        // hillside dips, and a straight edge would stand out of it).
        const xyz = (r, k) => {
          const [x, z] = at(rows[r].i, s, verts[r][k * 2]);
          return [x, verts[r][k * 2 + 1], z];
        };
        const tris = [];
        for (let r = 0; r + 1 < rows.length; r++) {
          for (let k = 0; k + 1 < M; k++) {
            tris.push(
                [r, k, r + 1, k, r, k + 1], [r, k + 1, r + 1, k, r + 1, k + 1]);
          }
        }
        const BC = [
          [1, 0, 0],
          [0, 1, 0],
          [0, 0, 1],
          [0.5, 0.5, 0],
          [0, 0.5, 0.5],
          [0.5, 0, 0.5],
          [1 / 3, 1 / 3, 1 / 3],
        ];
        const grid = (P3) => {
          const e = Math.max(
              Math.hypot(
                  P3[1][0] - P3[0][0], P3[1][1] - P3[0][1],
                  P3[1][2] - P3[0][2]),
              Math.hypot(
                  P3[2][0] - P3[0][0], P3[2][1] - P3[0][1],
                  P3[2][2] - P3[0][2]),
              Math.hypot(
                  P3[2][0] - P3[1][0], P3[2][1] - P3[1][1],
                  P3[2][2] - P3[1][2]));
          const n = clamp(Math.ceil(e / 0.5), 2, 32);
          const G = [];
          for (let a = 0; a <= n; a++) {
            for (let b = 0; b <= n - a; b++) {
              G.push([a / n, b / n, (n - a - b) / n]);
            }
          }
          return G;
        };
        // Where a row's face rises out of its toe, it meets the ground at its
        // first vertex that shows, not at its buried foot: its lowest 30 cm
        // are counted from there (else the loop pushed that vertex out over
        // the toe again). That vertex stays where it stands, on the ground,
        // as the foot does.
        const kFoot = rows.map((R, r) => {
          for (let k = 1; k < M - 1; k++) {
            if (show[r][k]) return k > 1 ? k : 0;
          }
          return 0;
        });
        const footY = kFoot.map((k, r) => verts[r][k * 2 + 1]);
        let dirty = tris;
        for (let pass = 0; pass < 12 && dirty.length; pass++) {
          const moved = new Set();
          for (const T of dirty) {
            const vs = [[T[0], T[1]], [T[2], T[3]], [T[4], T[5]]];
            const P3 = vs.map(([r, k]) => xyz(r, k));
            const on = vs.map(([r, k]) => show[r][k]);
            const nOn = on[0] + on[1] + on[2];
            const i = rows[T[0]].i;
            const ox = t.nx[i] * sgn(s);
            const oz = t.nz[i] * sgn(s);
            let over = 0;
            // A triangle running into the ground: only its corners that show
            // are held clear of it.
            for (const [a, b, c] of nOn === 0 ? grid(P3) :
                     nOn < 3 ? BC.slice(0, 3).filter((q, n) => on[n]) :
                               BC) {
              const x = P3[0][0] * a + P3[1][0] * b + P3[2][0] * c;
              const y = P3[0][1] * a + P3[1][1] * b + P3[2][1] * c;
              const z = P3[0][2] * a + P3[1][2] * b + P3[2][2] * c;
              if (nOn === 0) {
                over = Math.min(over, ground(x, z, i) - y - 0.15);
                continue;
              }
              // Measured from each corner's row's own foot.
              if (y - (footY[T[0]] * a + footY[T[2]] * b + footY[T[4]] * c) <
                  0.3) {
                continue;
              }
              over = Math.max(
                  over, ground(x, z, i) - (y - 0.03),
                  ground(x + ox * CLEAR / 2, z + oz * CLEAR / 2, i) - y);
            }
            if (nOn === 0) {
              if (over < 0) {
                for (const [r, k] of vs) {
                  verts[r][k * 2 + 1] += over;
                  moved.add(r * M + k);
                }
              }
              continue;
            }
            if (over <= 0) continue;
            for (const [r, k] of vs) {
              if (k <= kFoot[r] || !show[r][k]) continue;
              const bar = rows[r].bar;
              const L = verts[r][k * 2];
              if (L > bar + 0.11) {
                verts[r][k * 2] = Math.max(bar + 0.05, L - 0.06);
              } else {
                verts[r][k * 2 + 1] += over;
              }
              moved.add(r * M + k);
            }
          }
          dirty = moved.size ? tris.filter(
                                   (T) => moved.has(T[0] * M + T[1]) ||
                                       moved.has(T[2] * M + T[3]) ||
                                       moved.has(T[4] * M + T[5])) :
                               [];
        }
        // A closed ledge stays closed: where the loop above moved one of its
        // two vertices out of the hillside and not the other, both take the
        // one further out toward the road. So does a ledge the loop narrowed
        // below LEDGE (it moved the upper layer's foot out toward the lower
        // one's top): no sliver.
        for (let r = 0; r < rows.length; r++) {
          for (let j = 1; j < J; j++) {
            const a = 3 * j;
            const b = a + 1;
            const A = raw[r][a];
            const B = raw[r][b];
            const v = verts[r];
            if (!show[r][a] || !show[r][b] ||
                !((A[0] === B[0] && A[1] === B[1]) ||
                  (Math.abs(v[a * 2] - v[b * 2]) < LEDGE &&
                   Math.abs(v[a * 2 + 1] - v[b * 2 + 1]) < 0.1))) {
              continue;
            }
            const pick = a === kFoot[r] ? a :
                v[a * 2] < v[b * 2] ||
                    (v[a * 2] === v[b * 2] && v[a * 2 + 1] >= v[b * 2 + 1]) ?
                                          a :
                                          b;
            const o = pick === a ? b : a;
            v[o * 2] = v[pick * 2];
            v[o * 2 + 1] = v[pick * 2 + 1];
          }
        }
        // How much of the sun reaches each vertex past the hillside (faceMat,
        // SUN_DIR): from a vertex that shows, toward the sun at SUN_DIR
        // metres; the deepest the drawn ground stands over the ray there,
        // from 0 (1: all of the sun) to SUN_PEN (0: none). A buried vertex
        // takes the most of the ones that show next to it (1 if none): a facet
        // running into the ground keeps the light of the part that shows.
        const sunV =
            rows.map((R, r) => Float32Array.from({length: M}, (_, k) => {
              if (!show[r][k]) return -1;
              const [x, y, z] = xyz(r, k);
              let pen = 0;
              for (const d of SUN_DIR) {
                pen = Math.max(
                    pen,
                    ground(x + SUN.x * d, z + SUN.z * d, R.i) -
                        (y + SUN.y * d));
                if (pen >= SUN_PEN) break;
              }
              return 1 - smoothstep(0, SUN_PEN, pen);
            }));
        for (let r = 0; r < rows.length; r++) {
          for (let k = 0; k < M; k++) {
            if (show[r][k]) continue;
            let m = -1;
            for (let q = Math.max(0, r - 1);
                 q <= Math.min(rows.length - 1, r + 1); q++) {
              for (let c = Math.max(0, k - 1); c <= Math.min(M - 1, k + 1);
                   c++) {
                if (show[q][c]) m = Math.max(m, sunV[q][c]);
              }
            }
            sunV[r][k] = m < 0 ? 1 : m;
          }
        }
        for (let r = 0; r < rows.length; r++) {
          for (let k = 1; k < M - 1; k++) {
            if (show[r][k]) {
              info.rockSunV++;
              if (sunV[r][k] < 0.5) info.rockSunHid++;
            }
          }
        }
        // The mesh, its front toward the road on either side (sgn(s): the
        // rows run the other way round on the left).
        for (let c0 = 0; c0 < verts.length - 1; c0 += CHUNK) {
          const c1 = Math.min(verts.length - 1, c0 + CHUNK);
          const pos = [];
          const col = [];
          const idx = [];
          const shw = [];
          const sun = [];
          for (let r = c0; r <= c1; r++) {
            for (let k = 0; k < M; k++) {
              pos.push(...xyz(r, k));
              col.push(cols[r][k * 3], cols[r][k * 3 + 1], cols[r][k * 3 + 2]);
              shw.push(show[r][k]);
              sun.push(sunV[r][k]);
            }
          }
          for (let r = 0; r < c1 - c0; r++) {
            for (let k = 0; k < M - 1; k++) {
              const a = r * M + k;
              const b = a + M;
              if (s) {
                idx.push(a, a + 1, b, a + 1, b + 1, b);
              } else {
                idx.push(a, b, a + 1, a + 1, b, b + 1);
              }
            }
          }
          const g = new THREE.BufferGeometry();
          g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
          g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
          g.setAttribute('aSun', new THREE.Float32BufferAttribute(sun, 1));
          g.setIndex(idx);
          g.computeVertexNormals();
          g.computeBoundingSphere();
          const m = new THREE.Mesh(g, faceMat);
          m.castShadow = true;
          m.receiveShadow = true;
          m.name = 'psRockFace';
          sc.add(m);
          // For the checks: each row's sample and foot, which vertices show.
          m.userData.feet = [];
          m.userData.show = Uint8Array.from(shw);
          for (let r = c0; r <= c1; r++) {
            const [x, y, z] = xyz(r, 0);
            m.userData.feet.push([rows[r].i, s, x, y, z]);
          }
          info.rock++;
          // The netting: on the face where it shows, 3 cm off it along the
          // face's own normals, over the netted rows.
          const nor = g.attributes.normal;
          const npos = [];
          const nuv = [];
          const nidx = [];
          const map = new Map();
          for (const [r, al] of nets) {
            if (r < c0 || r > c1) continue;
            const R = r - c0;
            for (let k = 1; k < M - 1; k++) {
              const v = R * M + k;
              if (!shw[v]) continue;
              map.set(v, npos.length / 3);
              npos.push(
                  pos[v * 3] + nor.getX(v) * 0.03,
                  pos[v * 3 + 1] + nor.getY(v) * 0.03,
                  pos[v * 3 + 2] + nor.getZ(v) * 0.03);
              nuv.push(al / 0.6, pos[v * 3 + 1] / 0.6);
            }
          }
          for (let q = 0; q < idx.length; q += 3) {
            const a = map.get(idx[q]);
            const b = map.get(idx[q + 1]);
            const c = map.get(idx[q + 2]);
            if (a !== undefined && b !== undefined && c !== undefined) {
              nidx.push(a, b, c);
            }
          }
          if (nidx.length) {
            const ng = new THREE.BufferGeometry();
            ng.setAttribute(
                'position', new THREE.Float32BufferAttribute(npos, 3));
            ng.setAttribute('uv', new THREE.Float32BufferAttribute(nuv, 2));
            ng.setIndex(nidx);
            ng.computeVertexNormals();
            ng.computeBoundingSphere();
            const nm = new THREE.Mesh(ng, netMat);
            nm.receiveShadow = true;
            nm.name = 'psRockNet';
            sc.add(nm);
            info.rockNets++;
          }
        }
        // Posts along the top of the netting every 4 m: on the highest vertex
        // of the row that shows.
        for (let q = 0; q < nets.length; q++) {
          const [r, al] = nets[q];
          if (q && Math.floor(al / 4) === Math.floor(nets[q - 1][1] / 4)) {
            continue;
          }
          let kt = -1;
          for (let k = 1; k < M - 1; k++) {
            if (show[r][k]) kt = k;
          }
          if (kt < 2) continue;
          const [x, y, z] = xyz(r, kt);
          posts.push([x, y - 0.2, z, -t.yaw[rows[r].i], 1]);
        }
        info.rockRows += rows.length;
        for (const sh of show) {
          for (let k = 1; k < M - 1; k++) {
            if (!sh[k]) info.rockBuried++;
          }
        }
      }
    }
    const postG = new THREE.BoxGeometry(0.09, 1.7, 0.09);
    postG.translate(0, 0.85, 0);
    inst(
        postG,
        new THREE.MeshStandardMaterial(
            {color: 0x3c3e41, roughness: 0.6, metalness: 0.4}),
        posts, 'psRockNetPost');
    // Fallen stones are wet after the rain, as the ground is.
    inst(
        fallG,
        new THREE.MeshStandardMaterial(
            {color: o.wet ? wetJS(P.rock, WET.stone) : P.rock, roughness: 1}),
        falls, 'psRockFall');
    info.rockFalls = falls.length;
    // The cut's own ground as rock: where the hillside is too gentle for
    // the face (a slope of 20-40 degrees) the terrain shader shades it grey
    // limestone and scree instead of grass (terrainMat, ROCK_BAND). aRock on
    // the ground meshes (the corridor grid and the drape) marks the cut:
    // from the barrier line (soft over half a metre) to its top + CUT_PAST
    // (soft over the last two metres), between two rows as far as the
    // nearer one's, eased in at a run's ends. No grass or flower grows where
    // the ground reads as rock: the slope ramp too, from each vertex's own
    // normal as the shader has it, from a weight of ROCK_NOGRASS (where the
    // edge's scree starts).
    const wRow = (s, k, a) => {
      const e = cutE[s][k];
      if (!e) return 0;
      const b = t.bar[s][k];
      return e * smoothstep(b - 0.15, b + 0.35, a) *
          (1 - smoothstep(cutOut[s][k] - 1.5, cutOut[s][k] + 0.5, a));
    };
    // cutW's `under`: a vertex of the 2 m grid, which lies under the drape
    // out to its reach (RW.E). Hidden under the drape, a grid vertex takes
    // the weight at the drape's reach, so what shows of a triangle reaching
    // out onto the cut is the cut's ground. Else it took the verge's weight
    // 0 from its hidden corner and the cut's 1 from its far one: past the
    // drape, a 2 m smear of rock into grass.
    const DE = RW.E;
    const cutW = (x, z, hint, under) => {
      const i = t.nearest(x, z, hint);
      const al = t.along(i, x, z);
      if ((i === 0 && al < 0) || (i === N - 1 && al > 0) ||
          Math.abs(al) > 1.5 * ds) {
        return 0;
      }
      const lat = t.lateral(i, x, z);
      const s = lat >= 0 ? 1 : 0;
      const a = Math.abs(lat);
      const j = clamp(i + (al < 0 ? -1 : 1), 0, N - 1);
      const f = Math.min(1, Math.abs(al) / ds);
      const ai = under && DE ? Math.max(a, DE[s][i]) : a;
      const aj = under && DE ? Math.max(a, DE[s][j]) : a;
      return wRow(s, i, ai) * (1 - f) + wRow(s, j, aj) * f;
    };
    // The 2 m cells that can lie in a cut, with a sample near them (the hint
    // for t.nearest); only their vertices are looked at.
    const reg = new Map();
    const rk = (x, z) => Math.floor(x / 2) + ',' + Math.floor(z / 2);
    for (let s = 0; s < 2; s++) {
      for (let i = 0; i < N; i++) {
        if (cutE[s][i]) {
          for (let L = t.bar[s][i] - 1; L <= cutOut[s][i] + 1; L += 1) {
            const [x, z] = at(i, s, L);
            for (let a = -1; a <= 1; a++) {
              for (let b = -1; b <= 1; b++) {
                reg.set(rk(x + 2 * a, z + 2 * b), i);
              }
            }
          }
        }
      }
    }
    info.cutRock = 0;
    const vtx = [];
    for (const m of sc.children) {
      if (m.name !== 'rwTile' && m.name !== 'rwVerge') continue;
      const g = m.geometry;
      const p = g.attributes.position;
      const nr = g.attributes.normal;
      const A = g.attributes.aRock;
      if (!A) continue;
      let any = false;
      for (let v = 0; v < p.count; v++) {
        const x = p.getX(v);
        const z = p.getZ(v);
        const h = reg.get(rk(x, z));
        if (h === undefined) continue;
        // A grid vertex hidden under the drape paints its triangle as the
        // cut beyond it, but clears no grass round itself: it lies on the
        // rideable verge, and the drape over it is the verge's own ground.
        const w = cutW(x, z, h, m.name === 'rwTile');
        const w0 = m.name === 'rwTile' ? cutW(x, z, h) : w;
        vtx.push([x, z, w < 0.003 ? 0 : w, nr.getY(v)]);
        if (w < 0.003) continue;
        A.array[v] = w;
        any = true;
        info.cutRock++;
        if (w0 * smoothstep(ROCK_BAND.lo, ROCK_BAND.hi, 1 - nr.getY(v)) >=
            ROCK_NOGRASS) {
          coverDisc(x, z, 1.5);
        }
      }
      if (any) A.needsUpdate = true;
    }
    // The shader interpolates aRock and the normal separately and takes the
    // slope ramp of the product afterwards, so between vertices the painted
    // weight can be above both vertices' own (a rock-marked vertex on flat
    // ground next to a steep one with little mark). So the 1 m cells near
    // the cut are weighed as the shader does (the vertices within 1.5 m, by
    // inverse distance) at the centre and the four corners, and the grass
    // keeps off every one that reaches ROCK_NOGRASS.
    {
      const VC = new Map();
      const cKey = (x, z) => Math.floor(x) + ',' + Math.floor(z);
      for (const q of vtx) {
        (VC.get(cKey(q[0], q[1])) ||
         VC.set(cKey(q[0], q[1]), []).get(cKey(q[0], q[1])))
            .push(q);
      }
      const rb0At = (x, z) => {
        let sw = 0;
        let sa = 0;
        let sn = 0;
        for (let a = -1; a <= 1; a++) {
          for (let b = -1; b <= 1; b++) {
            for (const [vx, vz, w, ny] of VC.get(cKey(x + a, z + b)) || []) {
              const d = Math.hypot(vx - x, vz - z);
              if (d > 1.5) continue;
              const k = 1 / (d * d + 0.01);
              sw += k;
              sa += k * w;
              sn += k * ny;
            }
          }
        }
        return sw ?
            (sa / sw) * smoothstep(ROCK_BAND.lo, ROCK_BAND.hi, 1 - sn / sw) :
            0;
      };
      const seen = new Set();
      for (const [vx, vz, w] of vtx) {
        if (w) {
          for (let a = -2; a <= 2; a++) {
            for (let b = -2; b <= 2; b++) {
              const cx = Math.floor(vx) + a;
              const cz = Math.floor(vz) + b;
              const key = cx + ',' + cz;
              if (seen.has(key)) continue;
              seen.add(key);
              if ([
                    [0.5, 0.5],
                    [0.05, 0.05],
                    [0.95, 0.05],
                    [0.05, 0.95],
                    [0.95, 0.95],
                  ].some(([u, v]) => rb0At(cx + u, cz + v) >= ROCK_NOGRASS)) {
                o.cover(cx + 0.5, cz + 0.5);
              }
            }
          }
        }
      }
    }
  }
  // ---- Delineators (the German post: white, a black band with its
  // reflector) every 50 m on the open verge.
  {
    const g = new GeoBuilder();
    g.add(roundedBox(0.11, 1.0, 0.13, 0.03, 1), M(0, 0.5, 0), 0xf2f2ee);
    g.add(roundedBox(0.115, 0.2, 0.135, 0.02, 1), M(0, 0.88, 0), 0x17181b);
    g.add(roundedBox(0.02, 0.12, 0.06, 0.01, 1), M(-0.06, 0.78, 0), 0xf29a1a);
    const list = [];
    for (let k = 1; k * 50 / ds < N - 3; k++) {
      const i = Math.round(k * 50 / ds);
      for (const s of [0, 1]) {
        if (t.barType[s][i] !== 6 || t.bar[s][i] < hw + 0.6) continue;
        const d = Math.min(hw + 1.0, t.bar[s][i] - 0.1);
        const [x, z] = at(i, s, d);
        if (inBay(x, z, 0.5)) continue;
        // Reflector on its -x face: back down the road.
        list.push([x, gy(i, s, d) - 0.05, z, -t.yaw[i]]);
      }
    }
    info.delineators = inst(
        g.build(),
        new THREE.MeshStandardMaterial({vertexColors: true, roughness: 0.6}),
        list, 'psDelineator', false);
  }
  // ---- Kilometre stones on the right, every kilometre.
  {
    const g = new GeoBuilder();
    g.add(roundedBox(0.28, 0.5, 0.2, 0.06, 2), M(0, 0.25, 0), 0xe9e6de);
    g.add(roundedBox(0.29, 0.1, 0.21, 0.04, 2), M(0, 0.47, 0), 0xc8281e);
    const list = [];
    // Counted from the start line.
    for (let k = 1; t.startIdx + k * 1000 / ds <= N - 1; k++) {
      let i = t.startIdx + Math.round(k * 1000 / ds);
      let s = right(i);
      if (t.barType[s][i] === 2) s = 1 - s;
      i = clearOfBays(i, s, (j) => (isWide(j, s) ? hw + 1.1 : behind(j, s)));
      if (blocked(i, s)) {
        const P = place(
            i, s, (j, sd) => (isWide(j, sd) ? hw + 1.1 : behind(j, sd)), 30);
        if (!P) {
          info.dropped.push(['km', i, s]);
          continue;
        }
        info.moved.push(['km', i, s, P[0], P[1]]);
        [i, s] = P;
      }
      const d = furnD(i, s, 1.1, 'km');
      const [x, z] = at(i, s, d);
      kmAt.push([x, z]);
      list.push([x, gy(i, s, d) - 0.05, z, toRoad(i, s)]);
      o.cover(x, z);
      coverDisc(x, z, 1, noTree);
    }
    info.km = inst(
        g.build(),
        new THREE.MeshStandardMaterial({vertexColors: true, roughness: 0.8}),
        list, 'psKmStone', false);
  }
  // The corners (the track's own list) with how far each turns [rad]:
  // positive toward the traffic's right.
  const turnOf = (c) => {
    let a = 0;
    for (let i = c.from; i < c.to; i++) {
      const d = t.yaw[i + 1] - t.yaw[i];
      a += Math.atan2(Math.sin(d), Math.cos(d));
    }
    return a;
  };
  const corners =
      t.corners.filter((c) => c.to > c.from && c.to < N - 1).map((c) => {
        // The heading (cos, sin) turns toward (-sin, cos), the right, as the
        // yaw grows.
        const turn = turnOf(c);
        const r = right(c.apex);
        const ins = turn > 0 ? r : 1 - r;
        return {
          from: c.from,
          to: c.to,
          apex: c.apex,
          radius: c.radius,
          turn,
          inside: ins,
        };
      });
  // Boards and signs: the face and its grey back in one geometry and one
  // texture (the back's UVs all sit on a grey patch of it), one instanced
  // mesh per arrow direction; the posts below them one more. None of the
  // small furniture throws a shadow (a draw call each in the near shadow
  // map, for shadows a hand wide).
  const GREY = '#7d8186';
  // Non-indexed copies of [geometry, uv-or-null (null: keep its own)] in
  // one geometry.
  const merged = (parts) => {
    const pos = [];
    const nor = [];
    const uv = [];
    for (const [g0, fix] of parts) {
      const g = g0.index ? g0.toNonIndexed() : g0;
      g.computeVertexNormals();
      const Q = g.attributes.position;
      const Nn = g.attributes.normal;
      const U = g.attributes.uv;
      for (let k = 0; k < Q.count; k++) {
        pos.push(Q.getX(k), Q.getY(k), Q.getZ(k));
        nor.push(Nn.getX(k), Nn.getY(k), Nn.getZ(k));
        if (fix) {
          uv.push(fix[0], fix[1]);
        } else {
          uv.push(U.getX(k), U.getY(k));
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    return g;
  };
  const post = new THREE.CylinderGeometry(0.035, 0.035, 1, 6);
  post.translate(0, 0.5, 0);
  const posts = [];
  // ---- Chevron boards: red with white chevrons pointing the way the road
  // goes, along the outside of every corner under 40 m radius.
  {
    const BW = 1.0;
    const BH = 0.375;
    const FACE_GAP = 0.06;
    // 256 x 128: the board in the top 96 rows, grey below (the back).
    const tex = [1, -1].map((dir) => W.canvasTex(256, 128, (g, w) => {
      const h = 96;
      g.fillStyle = GREY;
      g.fillRect(0, 0, w, 128);
      g.fillStyle = '#c4202b';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#f3efe6';
      for (let k = 0; k < 3; k++) {
        const cx = w * (0.25 + 0.25 * k);
        const X = (v) => cx + dir * v;
        g.beginPath();
        g.moveTo(X(-26), 10);
        g.lineTo(X(-4), 10);
        g.lineTo(X(26), h / 2);
        g.lineTo(X(-4), h - 10);
        g.lineTo(X(-26), h - 10);
        g.lineTo(X(4), h / 2);
        g.closePath();
        g.fill();
      }
    }));
    const face = new THREE.PlaneGeometry(BW, BH);
    const fu = face.attributes.uv;
    for (let k = 0; k < fu.count; k++) {
      fu.setY(k, 0.25 + 0.75 * fu.getY(k));
    }
    const geo = merged([
      [face, null],
      [
        new THREE.BoxGeometry(BW + 0.02, BH + 0.02, 0.02)
            .translate(0, 0, -0.012),
        [0.5, 0.1],
      ],
    ]);
    const lists = [[], []];
    for (const c of corners) {
      if (c.radius >= 40) continue;
      const s = 1 - c.inside;
      const n = Math.max(3, Math.round((c.to - c.from) * ds / 9));
      for (let k = 0; k < n; k++) {
        let i = Math.round(c.from + (k + 0.5) * (c.to - c.from) / n);
        const d0 = isWide(i, s) ? hw + 1.3 : behind(i, s);
        {
          const [x0, z0] = at(i, s, d0);
          if (inBay(x0, z0, 0.6)) continue;
        }
        // Where a wall (2) or rock (3) is the edge at this sample, the board
        // is mounted flush on its face, as on a real pass: its road-side
        // face FACE_GAP (6 cm) in front of the barrier line, which a leaned
        // rider reaches (physics.js), on a thin pole (a bracket) hidden
        // behind it, 3 cm behind its plane, the pole's back 1 cm before the
        // line. The wall's face leans back from that line and no rock
        // vertex lies in front of it, so nothing intersects. A wall's end
        // pier (its cap reaches 0.13 m before the line) is the exception:
        // within 2 samples of a wall run's end, or where only a rock's taper
        // is near (the sample itself is open), the board moves on along the
        // corner up to 4 m instead.
        const mountable = (j) => t.barType[s][j] === 3 ||
            (t.barType[s][j] === 2 &&
             [-2, -1, 1, 2].every((o) => t.barType[s][j + o] === 2));
        let mount = false;
        if (blocked(i, s)) {
          if (mountable(i)) {
            mount = true;
          } else {
            const j0 = i;
            i = -1;
            for (let kk = 1; kk <= 4 && i < 0; kk++) {
              for (const j of [j0 + kk, j0 - kk]) {
                if (j < c.from || j > c.to) continue;
                if (mountable(j)) {
                  i = j;
                  mount = true;
                  break;
                }
                if (!blocked(j, s) &&
                    !inBay(
                        ...at(j, s, isWide(j, s) ? hw + 1.3 : behind(j, s)),
                        0.6)) {
                  i = j;
                  break;
                }
              }
            }
            if (i < 0) {
              info.dropped.push(['chevron', j0, s]);
              continue;
            }
            info.moved.push(['chevron', j0, s, i, s]);
          }
        }
        const d = mount ? t.bar[s][i] - FACE_GAP : furnD(i, s, 1.3, 'chevron');
        if (mount) info.mounted.push([i, s, t.barType[s][i]]);
        const [x, z] = at(i, s, d);
        const g0 = gy(i, s, d);
        const y = Math.max(g0, t.py[i]) + 1.05;
        const ry = toRoad(i, s);
        // The road's way along the board's +x.
        const fwd = Math.cos(t.yaw[i]) * Math.cos(ry) -
            Math.sin(t.yaw[i]) * Math.sin(ry);
        lists[fwd > 0 ? 0 : 1].push([x, y, z, ry]);
        coverDisc(x, z, 1, noTree);
        posts.push(
            mount ?
                [
                  x - Math.sin(ry) * 0.03,
                  g0 - 0.1,
                  z - Math.cos(ry) * 0.03,
                  ry,
                  0.4,
                  y + 0.1 - (g0 - 0.1),
                  0.4,
                ] :
                [
                  x - Math.sin(ry) * 0.04,
                  g0 - 0.1,
                  z - Math.cos(ry) * 0.04,
                  ry,
                  1,
                  y + 0.1 - (g0 - 0.1),
                  1,
                ]);
      }
    }
    info.chevrons = 0;
    lists.forEach((L, k) => {
      info.chevrons += inst(
          geo, new THREE.MeshStandardMaterial({map: tex[k], roughness: 0.6}), L,
          'psChevron', false);
    });
  }
  // ---- Curve signs (white triangle, red rim, the black arrow of the
  // hairpin's way) 80 m before every hairpin, on the right. The face is the
  // triangle itself (no transparent corners to test away); a grey patch in
  // the texture's corner is its back.
  const hairpins = corners.filter(
      (c) => Math.abs(c.turn) >= HAIRPIN && c.apex > t.startIdx + 10 &&
          c.apex < t.finishIdx - 10);
  {
    const SZ = 0.9;
    const tri = [[8, 240], [248, 240], [128, 32]];
    const tex = [1, -1].map((dir) => W.canvasTex(256, 256, (g) => {
      g.fillStyle = GREY;
      g.fillRect(0, 0, 256, 256);
      g.lineJoin = 'round';
      g.beginPath();
      tri.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.closePath();
      g.fillStyle = '#c4202b';
      g.fill();
      g.beginPath();
      g.moveTo(48, 214);
      g.lineTo(208, 214);
      g.lineTo(128, 76);
      g.closePath();
      g.fillStyle = '#f5f2ea';
      g.fill();
      g.strokeStyle = '#151515';
      g.lineWidth = 13;
      g.lineCap = 'butt';
      g.beginPath();
      g.moveTo(128, 202);
      g.lineTo(128, 160);
      g.quadraticCurveTo(128, 128, 128 + dir * 26, 122);
      g.stroke();
      g.fillStyle = '#151515';
      g.beginPath();
      g.moveTo(128 + dir * 48, 120);
      g.lineTo(128 + dir * 22, 104);
      g.lineTo(128 + dir * 24, 140);
      g.closePath();
      g.fill();
    }));
    const P2 =
        tri.map(([x, y]) => [(x / 256 - 0.5) * SZ, (0.5 - y / 256) * SZ]);
    const face = new THREE.BufferGeometry();
    face.setAttribute(
        'position',
        new THREE.Float32BufferAttribute(P2.flatMap(([x, y]) => [x, y, 0]), 3));
    face.setAttribute(
        'uv',
        new THREE.Float32BufferAttribute(
            tri.flatMap(([x, y]) => [x / 256, 1 - y / 256]), 2));
    const back =
        new THREE
            .ExtrudeGeometry(
                new THREE.Shape(P2.map(([x, y]) => new THREE.Vector2(x, y))),
                {depth: 0.02, bevelEnabled: false})
            .translate(0, 0, -0.022);
    const geo = merged([[face, null], [back, [0.02, 0.98]]]);
    const lists = [[], []];
    for (const c of hairpins) {
      let i = c.from - Math.round(80 / ds);
      if (i < 2) continue;
      let s = right(i);
      if (t.barType[s][i] === 2) s = 1 - s;
      i = clearOfBays(i, s, (j) => (isWide(j, s) ? hw + 1.5 : behind(j, s)));
      // Not in a wall or rock face: the other side, or on along the road
      // (60-100 m before the hairpin, so up to 20 m either way), else no
      // sign.
      if (blocked(i, s)) {
        const i0 = i;
        const P = place(
            i, s, (j, sd) => (isWide(j, sd) ? hw + 1.5 : behind(j, sd)), 20,
            (j, sd) => {
              const [x, z] =
                  at(j, sd, isWide(j, sd) ? hw + 1.5 : behind(j, sd));
              return !kmAt.some(([kx, kz]) => Math.hypot(kx - x, kz - z) < 4);
            });
        if (!P) {
          info.dropped.push(['sign', i0, s]);
          continue;
        }
        info.moved.push(['sign', i0, s, P[0], P[1]]);
        [i, s] = P;
      }
      const d = furnD(i, s, 1.5, 'sign');
      const [x, z] = at(i, s, d);
      const g0 = gy(i, s, d);
      const y = Math.max(g0, t.py[i]) + 2.0;
      const ry = toTraffic(i);
      lists[c.turn > 0 ? 0 : 1].push([x, y, z, ry]);
      coverDisc(x, z, 1, noTree);
      posts.push([
        x - Math.sin(ry) * 0.04,
        g0 - 0.1,
        z - Math.cos(ry) * 0.04,
        ry,
        1,
        y - (g0 - 0.1),
        1,
      ]);
    }
    info.signs = 0;
    lists.forEach((L, k) => {
      info.signs += inst(
          geo, new THREE.MeshStandardMaterial({map: tex[k], roughness: 0.55}),
          L, 'psCurveSign', false);
    });
  }
  inst(
      post,
      new THREE.MeshStandardMaterial(
          {color: C('#8e9297'), roughness: 0.55, metalness: 0.3}),
      posts, 'psPost', false);
  // ---- Marshal posts at every 3rd hairpin: a small open shelter with its
  // back board, a bench, the flags and an extinguisher.
  {
    const g = new GeoBuilder();
    const WOODC = 0x6b4b33;
    const WHITE = 0xe9e5dc;
    for (const [x, z] of [[-0.8, -0.6], [0.8, -0.6], [-0.8, 0.6], [0.8, 0.6]]) {
      g.add(new THREE.BoxGeometry(0.08, 2.2, 0.08), M(x, 1.1, z), WOODC);
    }
    g.add(
        new THREE.BoxGeometry(1.95, 0.08, 1.55), M(0, 2.24, 0, 0.06, 0, 0),
        WHITE);
    g.add(new THREE.BoxGeometry(1.7, 1.15, 0.04), M(0, 1.0, -0.62), 0xe0661c);
    g.add(new THREE.BoxGeometry(1.4, 0.06, 0.35), M(0, 0.46, -0.38), WOODC);
    for (const [x, cl, a] of [
             [-0.62, 0xf2c51c, 0.18], [0.55, 0xc8261e, -0.14]]) {
      g.add(
          new THREE.CylinderGeometry(0.014, 0.014, 1.25, 5),
          M(x, 0.62, 0.66, 0, 0, a), 0x3a3a3a);
      g.add(
          new THREE.BoxGeometry(0.55, 0.42, 0.012),
          M(x - Math.sin(a) * 0.55 + 0.28, 1.0, 0.66, 0, 0, a), cl);
    }
    g.add(
        new THREE.CylinderGeometry(0.075, 0.075, 0.5, 8), M(0.95, 0.25, 0.25),
        0xc0221a);
    const list = [];
    hairpins.forEach((c, k) => {
      if (k % 3 !== 2) return;
      // A spot a little behind the barrier line, on this leg of the road:
      // first one a rider can see (its roof above the ground between it and
      // the road's edge, from a rider's eye at the edge), then the flattest.
      // Never in or under a wall or rock face: at the apex if a side is
      // clear there (its sample and 4 either way free of wall and rock),
      // else on along the leg (3 m steps, up to 18 m either way) to the
      // nearest sample where one is.
      let best = null;
      for (const off of [0, 3, -3, 6, -6, 9, -9, 12, -12, 15, -15, 18, -18]) {
        const ia = c.apex + off;
        if (ia < 2 || ia > N - 3) continue;
        for (const s of [0, 1]) {
          if (blocked(ia, s)) continue;
          const d = t.bar[s][ia] + 1.8;
          const [x, z] = at(ia, s, d);
          const j = t.nearest(x, z, ia);
          if (Math.abs(j - ia) > 10 || inBay(x, z, 1.5)) continue;
          const y = surf(x, z).y;
          const cost = Math.abs(y - t.py[ia]);
          const eye = t.py[ia] + 1.4;
          const top = y + 2.2;
          let seen = top > t.py[ia] - 0.5;
          for (let e = hw + 0.5; seen && e < d - 0.5; e += 0.5) {
            if (gy(ia, s, e) > eye + (top - eye) * (e - hw) / (d - hw)) {
              seen = false;
            }
          }
          if (!best || (seen && !best.seen) ||
              (seen === best.seen && cost < best.cost)) {
            best = {x, z, y, cost, seen, ry: toRoad(ia, s), off};
          }
        }
        if (best) break;
      }
      if (!best) {
        info.dropped.push(['marshal', c.apex]);
        return;
      }
      if (best.off) info.marshalMoved.push([c.apex, best.off]);
      // No grass in it, no tree crown over it.
      list.push([best.x, best.y, best.z, best.ry]);
      coverDisc(best.x, best.z, 1.5);
      coverDisc(best.x, best.z, 4.5, noTree);
    });
    info.marshal = inst(
        g.build(),
        new THREE.MeshStandardMaterial({vertexColors: true, roughness: 0.8}),
        list, 'psMarshal');
  }
  info.hairpins = hairpins.length;
  info.tight = corners.filter((c) => c.radius < 40).length;
  // ---- Parking bays and houses, from the world file; nothing grows on
  // either. Bays: asphalt in a lighter, worn tone than the road's (vertex
  // colours; a lot beside the road must not read as a second lane), gravel
  // in the terrain's material, with their stall lines.
  {
    const am = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.94,
      metalness: 0,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const gm = tm.clone();
    gm.onBeforeCompile = tm.onBeforeCompile;
    gm.customProgramCacheKey = tm.customProgramCacheKey;
    gm.polygonOffset = true;
    gm.polygonOffsetFactor = -1;
    gm.polygonOffsetUnits = -1;
    const pm = RW.parkingMeshes(t, surf, {asphalt: am, gravel: gm});
    for (const m of pm) {
      sc.add(m);
    }
    info.parking = pm.reduce((a, m) => a + m.userData.polys, 0);
    const inPoly = (P, x, z) => {
      let r = false;
      for (let a = 0, b = P.length - 1; a < P.length; b = a++) {
        const za = P[a][1];
        const zb = P[b][1];
        if ((za > z) !== (zb > z) &&
            x < P[a][0] + (P[b][0] - P[a][0]) * (z - za) / (zb - za)) {
          r = !r;
        }
      }
      return r;
    };
    // The outlines as drawn, with their aprons; no tree within 1.5 m of one
    // either.
    for (const {O} of bays) {
      let x0 = 1e9;
      let x1 = -1e9;
      let z0 = 1e9;
      let z1 = -1e9;
      for (const [x, z] of O) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        z0 = Math.min(z0, z);
        z1 = Math.max(z1, z);
      }
      for (let a = Math.floor(x0); a <= x1; a++) {
        for (let b = Math.floor(z0); b <= z1; b++) {
          if (inPoly(O, a + 0.5, b + 0.5) || inPoly(O, a, b) ||
              inPoly(O, a + 1, b + 1)) {
            o.cover(a + 0.5, b + 0.5);
          }
        }
      }
      for (let a = Math.floor(x0 - 2); a <= x1 + 2; a++) {
        for (let b = Math.floor(z0 - 2); b <= z1 + 2; b++) {
          if (inBay(a + 0.5, b + 0.5, 1.5)) noTree.add(ckey(a + 0.5, b + 0.5));
        }
      }
    }
    const H = RW.houses(surf, t);
    sc.add(H.mesh);
    info.houses = H.mesh.userData.count;
    for (const f of H.foot) {
      // The house and its eaves: nothing grows; 3.5 m round it: no tree
      // (its crown would reach in).
      const r = Math.hypot(f.hu, f.hv) + 4;
      for (let a = Math.floor(f.ox - r); a <= f.ox + r; a++) {
        for (let b = Math.floor(f.oz - r); b <= f.oz + r; b++) {
          const dx = a + 0.5 - f.ox;
          const dz = b + 0.5 - f.oz;
          const u = Math.abs(dx * f.ux + dz * f.uz);
          const v = Math.abs(-dx * f.uz + dz * f.ux);
          if (u <= f.hu + 0.7 && v <= f.hv + 0.7) {
            o.cover(a + 0.5, b + 0.5);
          } else if (u <= f.hu + 3.5 && v <= f.hv + 3.5) {
            noTree.add(ckey(a + 0.5, b + 0.5));
          }
        }
      }
    }
  }
  // ---- The photographer: no tree on the tripod or in its line of sight to
  // where it fires.
  {
    const tp = sc.getObjectByName('photoTripod');
    const ph = t.def.photo;
    if (tp && ph) {
      const i = clamp(Math.round(ph.fire / ds), 0, N - 1);
      const x1 = t.px[i];
      const z1 = t.pz[i];
      const L = Math.hypot(x1 - tp.position.x, z1 - tp.position.z);
      coverDisc(tp.position.x, tp.position.z, 3, noTree);
      for (let u = 0; u <= L; u += 1) {
        coverDisc(
            tp.position.x + (x1 - tp.position.x) * u / L,
            tp.position.z + (z1 - tp.position.z) * u / L, 2.5, noTree);
      }
    }
  }
  info.ms = Math.round(performance.now() - T0);
  return info;
}

// ---------------------------------------------------------------- the world
/**
 * Builds the golden-hour world for the track (called by js/world.js for
 * every track): sky, haze and light, the ground, far ridges, sea, shadow
 * maps, clouds, the road and its dressing, vegetation and grass. Fills
 * this.surf / this.heightAt and the info objects the checks read.
 */
AX.World.prototype._buildStyled = function() {
  const t = this.track;
  const sc = this.scene;
  const N = t.n;
  const hw = t.hw;
  const rng = AX.RNG(20261119);
  const T0 = performance.now();
  const self = this;
  this.styled = true;
  this.startLights = this.startLights || [];
  // LOOP: a closed circuit (Waldring): kerbs and gravel instead of walls, one
  // start and finish line.
  const LOOP = !t.open;
  const KW = t.kerbW;
  // A real road (Kesselberg ...): ground, far mountains and lakes from its
  // baked world file (js/realworld.js), nothing procedural.
  const REAL = !!t.def.real;
  const RW = REAL ? AX.RealWorld.of(t) : null;
  // The partner circuit (Waldring <-> its Motard loop) is drawn too, closed
  // off by the ridden one's barriers. The natural ground always comes from
  // the main circuit, so both look the same.
  const XT = LOOP && t.def.pair ? AX.trackOf(t.def.pair) : null;
  const TN = XT && t.def.heightsFrom ? XT : t;
  const onT = (x, z, pad) => {
    const j = t.nearest(x, z, -1);
    const l = t.lateral(j, x, z);
    return Math.abs(t.along(j, x, z)) < 2.5 &&
        Math.abs(l) < t.bar[l < 0 ? 0 : 1][j] + (pad || 0);
  };
  const onRoadT = (x, z) => {
    const j = t.nearest(x, z, -1);
    return Math.abs(t.along(j, x, z)) < 2.5 &&
        Math.abs(t.lateral(j, x, z)) < hw + KW;
  };
  const TRKS = XT ? [t, XT] : [t];
  // LK: def.look, the circuit's own landscape (LOOKS); PQ its palette (P
  // itself without one). SEA: the sea of def.land (js/track.js _seaSetup).
  const LK = !REAL && t.def.look ? LOOKS[t.def.look] || null : null;
  const PQ = LK ? Object.assign(Object.create(P), LK.pal) : P;
  const SEA = !REAL && TN.sea ? TN.sea : null;
  // LAND: the canyon's land of def.land (js/track.js _landSetup); its mesas
  // take the mountains' rise too (natAt).
  const LAND = !REAL && TN.land ? TN.land : null;
  // The partner's road where it meets the ridden one: as far out as a bike on
  // the ridden circuit gets (across the ridden road and over the mouth of the
  // junction, up to just behind the wall of bales that closes it, WALL) it
  // lies in the ridden road's own plane, a centimetre under its surface; over
  // the next 8 m (EASE) it eases back to its own height. So a bike that runs
  // wide onto the other road still stands on what you see. Its ribbon, its
  // rails and the ground under it all ask xY().
  const WALL = hw + KW + 3;
  const FOOT = WALL + hw + 0.9 + 1;
  const EASE = 8;
  const XN = XT ? {j: new Int32Array(XT.n), d: new Float32Array(XT.n)} : null;
  if (XT) {
    for (let i = 0; i < XT.n; i++) {
      const j = t.nearest(XT.px[i], XT.pz[i], -1);
      XN.j[i] = j;
      XN.d[i] = Math.hypot(t.px[j] - XT.px[i], t.pz[j] - XT.pz[i]);
    }
  }
  const xY = (i, x, z) => {
    const own = XT.py[i];
    if (XN.d[i] > FOOT + EASE + 40) return own;
    const j = t.nearest(x, z, XN.j[i]);
    const out = Math.max(
        Math.abs(t.lateral(j, x, z)) - FOOT, Math.abs(t.along(j, x, z)) - 2.5,
        0);
    return out >= EASE ? own :
                         lerp(t.roadY(x, z, j), own, smoothstep(0, EASE, out));
  };

  // ---- Sky, haze, light
  // wet: after the rain (the ground here; road, mirror and spray elsewhere).
  const K = skyOf(this.skyId);
  this.skyK = K;
  this.wet = K.wet;
  // The sky runs through the same filmic curve as everything else, and its
  // horizon is the haze colour itself: far slopes fade into exactly the tone
  // that stands behind them.
  this.sky = new THREE.Mesh(
      new THREE.SphereGeometry(5000, 32, 16), new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        depthTest: false,
        fog: false,
        uniforms: {
          uTop: {value: K.top},
          uTopSun: {value: K.topSun},
          uWarm: {value: K.hazeWarm},
          uCool: {value: K.hazeCool},
          uDisc: {value: K.sunDisc},
          uGrad: {value: K.grad},
        },
        vertexShader:
            'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader:
            `uniform vec3 uTop; uniform vec3 uTopSun; uniform vec3 uWarm; uniform vec3 uCool; uniform vec3 uDisc; uniform float uGrad; varying vec3 vP;
        void main(){ vec3 d = normalize(vP); vec3 S = ${SUNV};
        float sd = clamp(dot(d, S) * 0.5 + 0.5, 0.0, 1.0), h = clamp(d.y, 0.0, 1.0);
        vec3 hor = mix(uCool, uWarm, pow(sd, 1.7));
        vec3 top = mix(uTop, uTopSun, pow(sd, 3.0));
        vec3 c = mix(hor, top, pow(h, uGrad));
        // the sun: a clean disc with a wide soft glow round it
        float s = max(dot(d, S), 0.0), aa = fwidth(s) * 1.5;
        c += uDisc * (pow(s, 12.0) * 0.022 + pow(s, 120.0) * 0.05 + pow(s, 1400.0) * 0.22);
        c = mix(c, uDisc, smoothstep(0.99955 - aa, 0.99955 + aa, s));
        c = mix(c, hor, clamp(-d.y * 8.0, 0.0, 1.0));
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <encodings_fragment>
        }`,
      }));
  this.sky.material.extensions = {derivatives: true};
  this.sky.renderOrder = -10;
  this.sky.frustumCulled = false;
  sc.add(this.sky);
  sc.fog = new THREE.Fog(0xffffff, K.flag, K.fogFar);
  this.hemi = new THREE.HemisphereLight(K.hemiSky, K.hemiGround, K.hemiI);
  sc.add(this.hemi);
  const sun = this.sun = new THREE.DirectionalLight(K.sun, K.sunI);
  this.sunDir = SUN.clone();
  // The graphics level: shadow map and grass density here, resolution in
  // game.js.
  const QL = this.q === 'low' ? 0 : this.q === 'medium' ? 1 : 2;
  // Ultra low (QL 0 too): a smaller near shadow map, half of Low's grass,
  // fewer trees.
  const UL = !!this.ultra;
  // Trash (UL too): shadows only from the far map, drawn once (none of the
  // bike); little grass, few trees.
  const TR = !!this.trash;
  // Near shadow map: 170 m square round a point ahead of the camera, PCF-soft
  // (edges about two texels wide, so shadows read as shapes). Ultra low: 1024
  // texels over 130 m, fewer casters drawn every frame; still snapped to
  // whole texels, so nothing shimmers.
  const SM = UL ? 1024 : QL === 0 ? 2048 : 4096;
  const NR = UL ? 65 : 85;
  sun.castShadow = true;
  sun.shadow.mapSize.set(SM, SM);
  this.shadowR = NR;
  Object.assign(
      sun.shadow.camera,
      {left: -NR, right: NR, top: NR, bottom: -NR, near: 40, far: 540});
  sun.shadow.bias = -0.0003;
  sun.shadow.normalBias = 0.045;
  sc.add(sun);
  sc.add(sun.target);
  {
    // The map's own axes: right and up as the shadow camera sees them. The
    // map is only ever moved by whole texels along them, and not at all along
    // the light (that changes depths, never where an edge falls).
    const z = SUN.clone();
    const r = new THREE.Vector3()
                  .crossVectors(new THREE.Vector3(0, 1, 0), z)
                  .normalize();
    const u = new THREE.Vector3().crossVectors(z, r);
    const tx = NR * 2 / SM;
    const c = new THREE.Vector3();
    this.placeNear = (x, y, zz) => {
      c.set(x, y, zz);
      const a = Math.round(c.dot(r) / tx) * tx;
      const b = Math.round(c.dot(u) / tx) * tx;
      const d = c.dot(z);
      sun.target.position.set(
          r.x * a + u.x * b + z.x * d, r.y * a + u.y * b + z.y * d,
          r.z * a + u.z * b + z.z * d);
      sun.position.copy(sun.target.position).addScaledVector(z, 320);
      sun.target.updateMatrixWorld();
      sun.updateMatrixWorld();
    };
    this._focus = new THREE.Vector3();
    this.placeSun = (focus) => {
      this._focus.set(focus.x, focus.y || 0, focus.z);
    };
    this.placeNear(t.px[0], t.py[0], t.pz[0]);
  }
  {
    // A soft environment for the bike's paint and visor, in the sky's
    // colours.
    const pm = new THREE.PMREMGenerator(this.renderer);
    const es = new THREE.Scene();
    const hor = K.hazeCool.clone().lerp(K.hazeWarm, 0.5);
    const envTop = K.top.clone().lerp(K.topSun, 0.35);
    const dome = new THREE.Mesh(
        new THREE.SphereGeometry(50, 16, 10), new THREE.ShaderMaterial({
          uniforms: {
            uTop: {value: envTop},
            uHor: {value: hor},
            uG: {value: PQ.gDeep},
          },
          side: THREE.BackSide,
          vertexShader:
              'varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
          fragmentShader:
              'uniform vec3 uTop; uniform vec3 uHor; uniform vec3 uG; varying vec3 vP; void main(){ float h=normalize(vP).y; vec3 up=mix(uHor,uTop,pow(max(h,0.0),0.5)); vec3 dn=mix(uHor,uG*0.6,clamp(-h*4.0,0.0,1.0)); vec3 c=mix(dn,up,step(0.0,h)); gl_FragColor=vec4(c,1.0);\n#include <encodings_fragment>\n}',
        }));
    es.add(dome);
    const blob = new THREE.Mesh(
        new THREE.SphereGeometry(5, 12, 8),
        new THREE.MeshBasicMaterial({color: new THREE.Color(6, 4.6, 3.2)}));
    blob.position.copy(SUN).multiplyScalar(42);
    es.add(blob);
    this.env = pm.fromScene(es, 0.03).texture;
    pm.dispose();
    dome.geometry.dispose();
    blob.geometry.dispose();
  }

  // ---- The natural ground: the track's terrain, rising to mountain walls
  // around the valley.
  const b = t.bounds;
  const cx = (b.minX + b.maxX) / 2;
  const cz = (b.minZ + b.maxZ) / 2;
  let natAt;
  let dRoad;
  let carved = false;
  // A real road: the baked terrain, no ridges, no rise to mountain walls.
  if (REAL) {
    natAt = RW.natAt;
  } else {
    const DF = 20;
    const dfx0 = b.minX - 900;
    const dfz0 = b.minZ - 900;
    const dfnx = Math.ceil((b.maxX - b.minX + 1800) / DF) + 1;
    const dfnz = Math.ceil((b.maxZ - b.minZ + 1800) / DF) + 1;
    const DR = new Float32Array(dfnx * dfnz);
    for (let j = 0; j < dfnz; j++) {
      for (let i = 0; i < dfnx; i++) {
        const x = dfx0 + i * DF;
        const z = dfz0 + j * DF;
        let m = 1e18;
        for (const tt of TRKS) {
          for (let k = 0; k < tt.n; k += 3) {
            const dx = tt.px[k] - x;
            const dz = tt.pz[k] - z;
            const d = dx * dx + dz * dz;
            if (d < m) m = d;
          }
        }
        DR[j * dfnx + i] = Math.sqrt(m);
      }
    }
    dRoad = (x, z) => {
      const fx = (x - dfx0) / DF;
      const fz = (z - dfz0) / DF;
      if (fx < 0 || fz < 0 || fx >= dfnx - 1 || fz >= dfnz - 1) {
        return 900 +
            Math.max(
                0,
                Math.hypot(
                    Math.max(b.minX - x, 0, x - b.maxX),
                    Math.max(b.minZ - z, 0, z - b.maxZ)) -
                    900);
      }
      const i = Math.floor(fx);
      const j = Math.floor(fz);
      const u = fx - i;
      const v = fz - j;
      const k = j * dfnx + i;
      return (DR[k] * (1 - u) + DR[k + 1] * u) * (1 - v) +
          (DR[k + dfnx] * (1 - u) + DR[k + dfnx + 1] * u) * v;
    };
    // A look's far land as a share of the mountains elsewhere (LK.hills).
    const HILLS = LK && LK.hills ? LK.hills : 1;
    const rise = (x, z) => {
      const d = dRoad(x, z);
      const r = smoothstep(150, 760, d);
      return (Math.pow(r, 1.4) * (300 + 70 * nA(x * 0.004, z * 0.004)) +
              smoothstep(320, 900, d) *
                  (nA(x * 0.011 + 3, z * 0.011) * 45 +
                   nA(x * 0.031, z * 0.031 + 7) * 12)) *
          HILLS;
    };
    const ridge = AX.trackUtil.ridge;
    natAt = (x, z) => {
      let h = TN.terrainH(x, z);
      carved = TN.lastCarve;
      const rg = ridge(x * 0.003, z * 0.003) * 70 - 20;
      const dOld = TN.lastRoadD;
      // The sea: nothing rises out of it, the mountains keep 250 m back from
      // the cliffs' brow, no sea inland. Within 12 m of the brow and past it
      // the coast is shaped again from this ground's own natural height, so
      // the cliff top and its face meet (Track.seaShape). seaFar: the outer
      // ground ends in the sea.
      if (SEA) {
        const q = TN.lastSea;
        const add = rg *
                (smoothstep(60, 500, dRoad(x, z)) - smoothstep(60, 500, dOld)) +
            rise(x, z) * smoothstep(0, 250, -q);
        return TN.seaFar(
            x, z,
            q > -12 ? TN.seaShape(TN.lastNat + add, q, x, z) :
                      TN.seaLift(h + add));
      }
      // The canyon: no mountain walls but a plain to the horizon, its benches
      // and buttes from 155 m from the road (Track.mesaShape on the height
      // before them, as terrainH has it); nearer, where the rise is still
      // nothing, as everywhere.
      if (LAND && LAND.mesas) {
        const dr = dRoad(x, z);
        const cor = rg * (smoothstep(60, 500, dr) - smoothstep(60, 500, dOld));
        return dr > 150 ? TN.mesaShape(TN.lastPre + cor, x, z, dr) :
                          h + cor + rise(x, z);
      }
      h += rg * (smoothstep(60, 500, dRoad(x, z)) - smoothstep(60, 500, dOld));
      return h + rise(x, z);
    };
  }

  // How much of the road is dirt at a sample (0..1): the asphalt runs out
  // into it over three metres at either end.
  const dirtF = (tt, i) => {
    const D = tt.def.dirt;
    if (!D) return 0;
    const sm = i * tt.ds;
    return smoothstep(D[0] - 1.5, D[0] + 1.5, sm) *
        (1 - smoothstep(D[1] - 1.5, D[1] + 1.5, sm));
  };
  // Where a circuit's verge counts from (the ground's and the edge skirt's
  // aRoad is 0 there; the ground shader tints the ground earth from there to
  // 0.5 m out): a kerb's outer edge + 0.6 m; where no kerb stands, the edge
  // of the strip it would take.
  // On dirt (the Motard's, its kerbs taken away) the dirt is the earth: the
  // verge counts from 0.5 m inside the ribbon's edge (hw + 0.35), so the
  // grass meets the dirt; eased with dirtF over the dirt's ends. Not the kerb
  // rule there: it laid a 2.1 m band of earth tint under the dirt's edge,
  // darker than dirt and grass, that read as looking under the road
  // (tools/circuit/edge.check.js verge).
  const vergeRef = (tt, sd, i) => {
    const r = tt.kerbEdge(sd, i) + 0.6;
    const f = LOOP ? dirtF(tt, i) : 0;
    return f > 0 ? r + (tt.hw - 0.15 - r) * f : r;
  };
  // ---- The fine ground: 2 m grid; road bed cut and filled in smoothly,
  // blended between neighbouring legs. A real road has it only on its
  // corridor tiles, with the verge laid exactly on the physics' ground
  // (js/realworld.js).
  const sIdx = t.stream ? t.stream.idx : -999;
  let gx0;
  let gz0;
  let gx1;
  let gz1;
  let surf;
  let tm;
  let yLo = 1e9;
  let yHi = -1e9;
  if (REAL) {
    ({x0: gx0, z0: gz0, x1: gx1, z1: gz1} = RW.bounds);
    tm = terrainMat(new THREE.Vector4(gx0, gz0, gx1, gz1), K.wet, true);
    tm.userData.box = new THREE.Vector4(gx0, gz0, gx1, gz1);
    this.terrainMat = tm;
    const FG = RW.fineGround(t, sc, tm);
    surf = FG.surf;
    yLo = FG.yLo;
    yHi = FG.yHi;
    this.fineInfo = FG.info;
    this.surf = surf;
    this.heightAt = (x, z) => surf(x, z).y;
  } else {
    const GSTEP = 2;
    const M0 = 170;
    gx0 = Math.floor((b.minX - M0) / GSTEP) * GSTEP;
    gz0 = Math.floor((b.minZ - M0) / GSTEP) * GSTEP;
    const gnx = Math.ceil((b.maxX + M0 - gx0) / GSTEP) + 1;
    const gnz = Math.ceil((b.maxZ + M0 - gz0) / GSTEP) + 1;
    const NV = gnx * gnz;
    gx1 = gx0 + (gnx - 1) * GSTEP;
    gz1 = gz0 + (gnz - 1) * GSTEP;
    const NAT = new Float32Array(NV);
    const CARVE = new Uint8Array(NV);
    for (let j = 0; j < gnz; j++) {
      for (let i = 0; i < gnx; i++) {
        const v = j * gnx + i;
        NAT[v] = natAt(gx0 + i * GSTEP, gz0 + j * GSTEP);
        CARVE[v] = carved ? 1 : 0;
      }
    }
    const SW = new Float64Array(NV);
    const SF = new Float64Array(NV);
    const BD = new Float32Array(NV).fill(1e9);
    const GE = new Float32Array(NV).fill(99);
    const GW = new Uint8Array(NV);
    const GV = new Float32Array(NV).fill(-9);
    const GR = new Float32Array(NV).fill(99);
    const GIN = new Float32Array(NV).fill(99);
    const RY = new Float32Array(NV).fill(1e9);
    const R = 22;
    // Circuit gravel traps as drawn: the physics band, but drawn in toward the
    // barrier over the first and last 14 m of each trap.
    const bands = (t) => {
      const N = t.n;
      const GA = [new Float32Array(N), new Float32Array(N)];
      const GB = [new Float32Array(N), new Float32Array(N)];
      if (LOOP) {
        for (const sd of [0, 1]) {
          const on = (i) => t.g0[sd][((i % N) + N) % N] > 0;
          for (let i = 0; i < N; i++) {
            if (!on(i)) continue;
            let a = 0;
            let b2 = 0;
            while (a < 14 && on(i - a - 1)) {
              a++;
            }
            while (b2 < 14 && on(i + b2 + 1)) {
              b2++;
            }
            const f = smoothstep(0, 14, Math.min(a, b2) + 1);
            const g0 = t.g0[sd][i];
            const g1 = t.g1[sd][i];
            GA[sd][i] = g1 - (g1 - g0) * (0.15 + 0.85 * f);
            GB[sd][i] = g1;
          }
        }
      }
      return [GA, GB];
    };
    // A circuit's tabletop (def.jump, the Motard's; js/track.js jumpY: how
    // much of py it is) stands on an earth body. The blend below runs on the
    // road without it, and the jump is laid onto the ground afterwards (JG):
    // its full height under the road and out over the shoulder one grid step
    // further (the 2 m triangles reach the skirt's foot at full height), then a
    // bank down over JB [m].
    // Not blended in with the road: that smeared it into a mound a few metres
    // along, the ground sagging up to 31 cm under the ribbon's edge beside the
    // 7 m top, so from a low eye the dirt stood as a lip over the earth skirt
    // (edge.check.js shoulder).
    const JG = new Float32Array(NV);
    const JB = 2.5;
    const corridor = (t, X) => {
      const N = t.n;
      const [GA, GB] = bands(t);
      const JY = LOOP ? t.jumpY : null;
      for (let i = 0; i < N; i++) {
        const px = t.px[i];
        const pz = t.pz[i];
        const nx = t.nx[i];
        const nz = t.nz[i];
        const y0 = t.py[i];
        const nearStream = !X && Math.abs(i - sIdx) < 30;
        const nearT = X && XN.d[i] < FOOT + EASE + R + 2;
        const Ri = LOOP ?
            Math.min(50, Math.max(R, t.bar[0][i] + 14.5, t.bar[1][i] + 14.5)) :
            R;
        // The partner's road where it runs on the ridden one: that one shapes
        // the ground.
        if (X && onRoadT(px, pz)) continue;
        // apX (def.apron): how far out the apron reaches on either side, + 0.6
        // m as past a kerb; 0 where there is none. The ground stays under it as
        // under the road, and the earth by the edge lies past it, not under it.
        // Not on the partner circuit's road (X: the Waldring seen from its
        // Motard loop), whose ribbon is drawn without its apron: there the
        // earth lies by its kerbs as it is drawn.
        const apX = LOOP && !X && t.def.apron && t.apronW ?
            [0, 1].map(
                (sd) => t.apronW[sd][i] > 0 ?
                    t.kerbEdge(sd, i) + t.apronW[sd][i] + 0.6 :
                    0) :
            [0, 0];
        const ix0 = Math.max(0, Math.floor((px - Ri - gx0) / GSTEP));
        const ix1 = Math.min(gnx - 1, Math.ceil((px + Ri - gx0) / GSTEP));
        const iz0 = Math.max(0, Math.floor((pz - Ri - gz0) / GSTEP));
        const iz1 = Math.min(gnz - 1, Math.ceil((pz + Ri - gz0) / GSTEP));
        for (let iz = iz0; iz <= iz1; iz++) {
          for (let ix = ix0; ix <= ix1; ix++) {
            const dx = gx0 + ix * GSTEP - px;
            const dz = gz0 + iz * GSTEP - pz;
            const d2 = dx * dx + dz * dz;
            if (d2 > Ri * Ri) continue;
            const d = Math.sqrt(d2);
            const lat = dx * nx + dz * nz;
            const s = lat >= 0 ? 1 : 0;
            const e = Math.abs(lat);
            const bar = t.bar[s][i];
            const wall = !LOOP && t.barType[s][i] === 2;
            const v = iz * gnx + ix;
            const nat = NAT[v];
            // jy: the tabletop, laid on below.
            const xy = nearT && e < bar + 14;
            const jy = JY && !xy ? JY[i] : 0;
            const y = xy ? xY(i, px + dx, pz + dz) : y0 - jy;
            let F;
            if (nearStream && CARVE[v]) {
              F = nat;
            } else if (e < bar + 0.3) {
              F = y - 0.12;
            } else if (wall) {
              F = e < bar + 3 ? y - 0.12 :
                                lerp(
                                    y + t.wallH[s][i] + 0.06, nat,
                                    smoothstep(bar + 3, bar + 14, e));
            } else {
              F = lerp(y - 0.1, nat, smoothstep(bar + 0.5, bar + 14, e));
            }
            const q = 1 / (d + 0.5);
            const q2 = q * q;
            const w = q2 * q2 * q2;
            SW[v] += w;
            SF[v] += w * F;
            const al = dx * t.tx[i] + dz * t.tz[i];
            const beside = Math.abs(al) < 1.5;
            // Under this road's ribbon (either circuit's) the ground stays
            // below it: 6 cm under the ribbon where this grid point lies along
            // the road, not under this sample's own height. Only from the
            // samples within one step along (heightAt holds its slope one step
            // either way and no further; every point has such a sample). Not
            // from every sample up to 1.5 m along: on a steep grade that put
            // the bed grade x 1.5 m lower (36 cm under the ribbon's edge on Il
            // Tuffo's 17 %). The partner near the ridden road: y is its height
            // at the point already (xY). sh, the shoulder: how far out the
            // ground counts as under the road.
            const sh = t.kerb[s][i] ? t.kerbEdge(s, i) + 0.6 : hw + 0.9;
            if (LOOP && Math.abs(al) <= t.ds && (e < sh || e < apX[s])) {
              const yr = xy ? y : t.heightAt(i, al);
              if (yr - 0.06 < RY[v]) RY[v] = yr - 0.06;
            }
            // The tabletop's earth body.
            if (jy > 0 && Math.abs(al) <= t.ds) {
              const j = jy * (1 - smoothstep(sh + GSTEP, sh + GSTEP + JB, e));
              if (j > JG[v]) JG[v] = j;
            }
            // Beside this sample of the ridden circuit: how far past its
            // barrier.
            if (!X && beside && e - bar < GIN[v]) GIN[v] = e - bar;
            if (d < BD[v]) {
              BD[v] = d;
              GE[v] = e - bar;
              GW[v] = wall ? 1 : 0;
              if (LOOP) {
                const g0 = GA[s][i];
                GV[v] = g0 > 0 ? Math.min(e - g0, GB[s][i] + 0.6 - e) : -9;
                GR[v] = e - (apX[s] || vergeRef(t, s, i));
              }
            }
          }
        }
      }
    };
    for (const tt of TRKS) {
      corridor(tt, tt !== t);
    }
    // Inside the ridden circuit's barriers is inside, even where the partner's
    // centre line is nearer: no trees, rocks or fences there.
    for (let v = 0; v < NV; v++) {
      if (GIN[v] < GE[v]) GE[v] = GIN[v];
    }
    // The blend of neighbouring legs (and the natural ground past their
    // barriers) must never lift the ground through a road.
    const capRoad = (GH) => {
      for (let v = 0; v < NV; v++) {
        if (GH[v] > RY[v]) GH[v] = RY[v];
      }
    };
    const GH = new Float32Array(NV);
    for (let v = 0; v < NV; v++) {
      GH[v] = (SW[v] > 0 ? SF[v] / SW[v] : NAT[v]) + JG[v];
    }
    capRoad(GH);
    // Every query interpolates exactly like the mesh triangles: what is placed
    // with surf() sits on what you see.
    const surfE = {y: 0, e: 0, w: 0};
    surf = (x, z) => {
      const fx = (x - gx0) / GSTEP;
      const fz = (z - gz0) / GSTEP;
      if (fx < 0 || fz < 0 || fx > gnx - 1 || fz > gnz - 1) {
        surfE.y = natAt(x, z);
        surfE.e = 99;
        surfE.w = 0;
        return surfE;
      }
      const ix = Math.min(gnx - 2, Math.floor(fx));
      const iz = Math.min(gnz - 2, Math.floor(fz));
      const u = fx - ix;
      const v = fz - iz;
      const a = iz * gnx + ix;
      const bb = (iz + 1) * gnx + ix;
      const c = bb + 1;
      const d = a + 1;
      if (u + v <= 1) {
        surfE.y = GH[a] + (GH[d] - GH[a]) * u + (GH[bb] - GH[a]) * v;
        surfE.e = GE[a] + (GE[d] - GE[a]) * u + (GE[bb] - GE[a]) * v;
      } else {
        surfE.y =
            GH[c] + (GH[bb] - GH[c]) * (1 - u) + (GH[d] - GH[c]) * (1 - v);
        surfE.e =
            GE[c] + (GE[bb] - GE[c]) * (1 - u) + (GE[d] - GE[c]) * (1 - v);
      }
      surfE.w = GW[(v < 0.5 ? iz : iz + 1) * gnx + (u < 0.5 ? ix : ix + 1)];
      return surfE;
    };
    this.surf = surf;
    this.heightAt = (x, z) => surf(x, z).y;
    // Off the asphalt of a circuit the bikes are drawn standing on this ground,
    // not on the road's plane carried out sideways (js/models.js).
    if (LOOP) t.groundY = this.heightAt;
    tm = terrainMat(
        new THREE.Vector4(gx0, gz0, gx1, gz1), K.wet, undefined, undefined,
        LK ? {
          id: LK.id,
          pal: LK.pal,
          sea: SEA ? SEA.level : null,
          bands: !!LK.bands,
        } :
             undefined);
    this.terrainMat = tm;
    {
      // One set of normals for the whole grid, then tiles of 64 x 64 cells
      // (culled one by one, no seams in the shading).
      const pos = new Float32Array(NV * 3);
      const idx = new Uint32Array((gnx - 1) * (gnz - 1) * 6);
      let k = 0;
      for (let j = 0; j < gnz; j++) {
        for (let i = 0; i < gnx; i++) {
          const v = j * gnx + i;
          pos[v * 3] = gx0 + i * GSTEP;
          pos[v * 3 + 1] = GH[v];
          pos[v * 3 + 2] = gz0 + j * GSTEP;
        }
      }
      for (let j = 0; j < gnz - 1; j++) {
        for (let i = 0; i < gnx - 1; i++) {
          const a = j * gnx + i;
          const bb = a + gnx;
          const c = bb + 1;
          const d = a + 1;
          idx[k++] = a;
          idx[k++] = bb;
          idx[k++] = d;
          idx[k++] = bb;
          idx[k++] = c;
          idx[k++] = d;
        }
      }
      const big = new THREE.BufferGeometry();
      big.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      big.setIndex(new THREE.BufferAttribute(idx, 1));
      big.computeVertexNormals();
      const NOR = big.attributes.normal.array;
      big.dispose();
      const TS = 64;
      for (let tj = 0; tj < gnz - 1; tj += TS) {
        for (let ti = 0; ti < gnx - 1; ti += TS) {
          const nx = Math.min(TS, gnx - 1 - ti) + 1;
          const nz = Math.min(TS, gnz - 1 - tj) + 1;
          const p2 = new Float32Array(nx * nz * 3);
          const n2 = new Float32Array(nx * nz * 3);
          const r2 = new Float32Array(nx * nz);
          const i2 = [];
          const v2 = new Float32Array(nx * nz);
          for (let j = 0; j < nz; j++) {
            for (let i = 0; i < nx; i++) {
              const v = (tj + j) * gnx + ti + i;
              const o = j * nx + i;
              p2[o * 3] = pos[v * 3];
              p2[o * 3 + 1] = pos[v * 3 + 1];
              p2[o * 3 + 2] = pos[v * 3 + 2];
              n2[o * 3] = NOR[v * 3];
              n2[o * 3 + 1] = NOR[v * 3 + 1];
              n2[o * 3 + 2] = NOR[v * 3 + 2];
              r2[o] = LOOP ? GR[v] : GE[v];
              v2[o] = GV[v];
            }
          }
          for (let j = 0; j < nz - 1; j++) {
            for (let i = 0; i < nx - 1; i++) {
              const a = j * nx + i;
              const bb = a + nx;
              const c = bb + 1;
              const d = a + 1;
              i2.push(a, bb, d, bb, c, d);
            }
          }
          const g = new THREE.BufferGeometry();
          g.setAttribute('position', new THREE.BufferAttribute(p2, 3));
          g.setAttribute('normal', new THREE.BufferAttribute(n2, 3));
          g.setAttribute('aRoad', new THREE.BufferAttribute(r2, 1));
          g.setAttribute('aGrav', new THREE.BufferAttribute(v2, 1));
          g.setIndex(i2);
          g.computeBoundingSphere();
          // Drawn after the rest of the solid picture (renderOrder 1; the outer
          // ground 2), as on a real road (js/realworld.js): the ground's shader
          // is the costliest there is, and drawn last the depth test skips
          // every pixel a tuft, tree, rail or wall already covers. The picture
          // is the same (depth decides, not the order). Waldring grid, 1920 x
          // 1080: 0.7 ms less GPU.
          const m = new THREE.Mesh(g, tm);
          m.receiveShadow = true;
          m.name = 'psFine';
          m.renderOrder = 1;
          sc.add(m);
        }
      }
    }
    // Outer ground out to the mountain walls, sunk a little wherever the fine
    // grid lies over it.
    {
      const S = AX.trackUtil.COARSE;
      const st = 20;
      const n = Math.round(S * 2 / st);
      const g = new THREE.PlaneGeometry(S * 2, S * 2, n, n);
      g.rotateX(-Math.PI / 2);
      g.translate(cx, 0, cz);
      const p = g.attributes.position;
      const rd = new Float32Array(p.count).fill(99);
      for (let k = 0; k < p.count; k++) {
        const x = p.getX(k);
        const z = p.getZ(k);
        const inside = x > gx0 + 4 && x < gx1 - 4 && z > gz0 + 4 && z < gz1 - 4;
        let y = natAt(x, z);
        if (inside) {
          y -= 8;
          for (const [ox, oz] of [
                   [0, 0], [10, 0], [-10, 0], [0, 10], [0, -10]]) {
            y = Math.min(y, surf(x + ox, z + oz).y - 3);
          }
        }
        p.setY(k, y);
      }
      g.setAttribute('aRoad', new THREE.BufferAttribute(rd, 1));
      g.setAttribute(
          'aGrav',
          new THREE.BufferAttribute(new Float32Array(p.count).fill(-9), 1));
      g.computeVertexNormals();
      // Drawn last of all: see psFine.
      const m = new THREE.Mesh(g, tm);
      m.receiveShadow = true;
      m.name = 'psCoarse';
      m.renderOrder = 2;
      sc.add(m);
    }
    // Hazy silhouettes beyond: three rings of ridges. Each takes the sky's own
    // horizon tone for its direction (warm toward the sun, cool away from it)
    // and keeps a share of its own colour: the nearest ring the most, the
    // farthest the least. That gives three clear steps of depth; mist gathers
    // at the foot of every ridge.
    {
      const y0 = t.planeH(cx, cz);
      const ring = (R2, hMin, hMax, col, seed, keep) => {
        const n = 720;
        const pos = [];
        const idx = [];
        for (let k = 0; k <= n; k++) {
          const a = (k / n) * 6.283;
          const ca = Math.cos(a);
          const sa = Math.sin(a);
          const pk = (f, o) => 1 - Math.abs(nA(ca * f + o + seed, sa * f - o));
          let rid = hMin +
              (hMax - hMin) *
                  clamp(
                      Math.pow(pk(4.0, 0.3), 1.6) * 0.55 +
                          Math.pow(pk(11.0, 2.1), 2.0) * 0.32 +
                          pk(29.0, 5.7) * 0.13,
                      0, 1);
          // The canyon: the ridges' line in flat-topped steps, a third of their
          // height each (far mesas).
          if (LK && LK.mesaRing) {
            const S = (hMax - hMin) / 3;
            const u = (rid - hMin) / S;
            const k = Math.floor(u);
            rid = hMin + S * Math.min(k + smoothstep(0.8, 1, u - k), 3);
          }
          // The sea: over it the ridges sink below the horizon, from 600 m
          // before the coast line; the sea plane covers them.
          const top = SEA ?
              lerp(
                  y0 + rid, SEA.level - 40,
                  smoothstep(
                      -600, 0,
                      TN.seaQ(cx + Math.cos(a) * R2, cz + Math.sin(a) * R2))) :
              y0 + rid;
          pos.push(
              cx + Math.cos(a) * R2, y0 - 100, cz + Math.sin(a) * R2,
              cx + Math.cos(a) * R2 * 0.97, top, cz + Math.sin(a) * R2 * 0.97);
          if (k < n) {
            const bb = k * 2;
            idx.push(bb, bb + 1, bb + 2, bb + 1, bb + 3, bb + 2);
          }
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setIndex(idx);
        const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
          side: THREE.DoubleSide,
          fog: false,
          uniforms: {
            uCol: {value: col},
            uWarm: {value: K.hazeWarm},
            uCool: {value: K.hazeCool},
            uKeep: {value: keep},
            uY: {value: new THREE.Vector2(y0, y0 + hMax)},
          },
          vertexShader:
              'varying vec3 vW; void main(){ vW = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
          fragmentShader:
              `uniform vec3 uCol; uniform vec3 uWarm; uniform vec3 uCool; uniform float uKeep; uniform vec2 uY; varying vec3 vW;
            void main(){ vec3 d = normalize(vW - cameraPosition); float sd = clamp(dot(d, ${
                  SUNV}) * 0.5 + 0.5, 0.0, 1.0);
              vec3 hor = mix(uCool, uWarm, pow(sd, 1.7));
              float k = uKeep * mix(0.35, 1.0, smoothstep(uY.x, uY.y * 0.75, vW.y));
              gl_FragColor = vec4(mix(hor, uCol, k), 1.0);
              #include <tonemapping_fragment>
              #include <encodings_fragment>
            }`,
        }));
        m.renderOrder = -5;
        m.name = 'psRing';
        sc.add(m);
      };
      const RH = LK && LK.hills ? LK.hills : 1;
      ring(4700, 350 * RH, 1350 * RH, K.ring[2], 9.1, 0.3);
      ring(3600, 300 * RH, 950 * RH, K.ring[1], 4.7, 0.48);
      ring(2300, 300 * RH, 700 * RH, K.ring[0], 1.3, 0.66);
    }
    // The sea (def.land.sea): one plane at its level, 6 km out every way, past
    // the haze. Its colour is the water's, shaded toward the sky's haze; the
    // low sun's glitter on it is the sun's own light and the sky's environment
    // (no texture, no reflection pass). It meets the ground where the cliffs
    // fall below it (js/track.js _seaH: the ground past the brow lies 8 m under
    // it, the land never under 3 m above it).
    if (SEA) {
      const g = new THREE.PlaneGeometry(12000, 12000);
      g.rotateX(-Math.PI / 2);
      g.translate(cx, SEA.level, cz);
      g.setAttribute(
          'aCoast',
          new THREE.Float32BufferAttribute(
              new Float32Array(g.attributes.position.count).fill(999), 1));
      // seaMat: the swell, the sun's glitter and the foam; the wind (and the
      // swell with it) comes in from the sea. Lite on Low, Ultra low, Trash.
      const sm = seaMat(
          this.env, new THREE.Vector2(-SEA.dx, -SEA.dz),
          K.sun.clone().multiplyScalar(K.sunI * (K.wet ? 1.3 : 1)), QL === 0);
      const m = new THREE.Mesh(g, sm);
      m.name = 'psSea';
      sc.add(m);
      // The foam strip: the sea again, in the same material, over the water
      // within 40 m of the coast on a 3 m grid. It carries aCoast: metres from
      // the nearest point where the ground as drawn (the fine ground, else the
      // outer ground) stands at or above the water, a chamfer distance over
      // that grid. Drawn 3 cm over the plane and with a polygon offset (both
      // shade alike, so no seam shows); under the cliffs the ground hides it.
      // Only where the road is within 850 m (the foam has faded out long
      // before) and inside the outer ground's square less its last 300 m
      // (where seaFar sinks the land: no coast drawn there). Found on 15 m
      // cells first: those whose corners' seaQ lies between -25 m (inland of
      // that, all land: seaLift keeps it 3 m over the water) and 70 m.
      {
        const L = SEA.level;
        const FS = 3;
        const CS = 15;
        const RF = CS / FS;
        const CO = AX.trackUtil.COARSE - 300;
        const inF = (x, z) => x > gx0 && x < gx1 && z > gz0 && z < gz1;
        const x0 = Math.max(b.minX - 800, cx - CO);
        const z0 = Math.max(b.minZ - 800, cz - CO);
        const cnx = Math.floor((Math.min(b.maxX + 800, cx + CO) - x0) / CS);
        const cnz = Math.floor((Math.min(b.maxZ + 800, cz + CO) - z0) / CS);
        const Q = new Float32Array((cnx + 1) * (cnz + 1));
        for (let j = 0; j <= cnz; j++) {
          for (let i = 0; i <= cnx; i++) {
            Q[j * (cnx + 1) + i] = TN.seaQ(x0 + i * CS, z0 + j * CS);
          }
        }
        const fnx = cnx * RF + 1;
        const fnz = cnz * RF + 1;
        const D = new Float32Array(fnx * fnz).fill(1e9);
        const cand = [];
        for (let j = 0; j < cnz; j++) {
          for (let i = 0; i < cnx; i++) {
            const q = [
              Q[j * (cnx + 1) + i],
              Q[j * (cnx + 1) + i + 1],
              Q[(j + 1) * (cnx + 1) + i],
              Q[(j + 1) * (cnx + 1) + i + 1],
            ];
            const all = Math.max(...q) < -25;
            if (!all &&
                (Math.min(...q) > 70 ||
                 dRoad(x0 + (i + 0.5) * CS, z0 + (j + 0.5) * CS) > 850)) {
              continue;
            }
            if (!all) cand.push(i, j);
            for (let c = 0; c <= RF; c++) {
              for (let a = 0; a <= RF; a++) {
                const fi = i * RF + a;
                const fj = j * RF + c;
                const x = x0 + fi * FS;
                const z = z0 + fj * FS;
                if (all || (inF(x, z) ? surf(x, z).y : natAt(x, z)) >= L) {
                  D[fj * fnx + fi] = 0;
                }
              }
            }
          }
        }
        const dg = FS * Math.SQRT2;
        for (let j = 0; j < fnz; j++) {
          for (let i = 0; i < fnx; i++) {
            const v = j * fnx + i;
            let d = D[v];
            if (!d) continue;
            if (i > 0) d = Math.min(d, D[v - 1] + FS);
            if (j > 0) {
              d = Math.min(d, D[v - fnx] + FS);
              if (i > 0) d = Math.min(d, D[v - fnx - 1] + dg);
              if (i < fnx - 1) d = Math.min(d, D[v - fnx + 1] + dg);
            }
            D[v] = d;
          }
        }
        for (let j = fnz - 1; j >= 0; j--) {
          for (let i = fnx - 1; i >= 0; i--) {
            const v = j * fnx + i;
            let d = D[v];
            if (!d) continue;
            if (i < fnx - 1) d = Math.min(d, D[v + 1] + FS);
            if (j < fnz - 1) {
              d = Math.min(d, D[v + fnx] + FS);
              if (i < fnx - 1) d = Math.min(d, D[v + fnx + 1] + dg);
              if (i > 0) d = Math.min(d, D[v + fnx - 1] + dg);
            }
            D[v] = d;
          }
        }
        const vi = new Map();
        const pos = [];
        const cst = [];
        const idx = [];
        const vOf = (fi, fj) => {
          const k = fj * fnx + fi;
          let n = vi.get(k);
          if (n == null) {
            n = pos.length / 3;
            vi.set(k, n);
            pos.push(x0 + fi * FS, L + 0.03, z0 + fj * FS);
            cst.push(Math.min(D[k], 999));
          }
          return n;
        };
        for (let n = 0; n < cand.length; n += 2) {
          for (let c = 0; c < RF; c++) {
            for (let a = 0; a < RF; a++) {
              const fi = cand[n] * RF + a;
              const fj = cand[n + 1] * RF + c;
              const k = fj * fnx + fi;
              const d4 = [D[k], D[k + 1], D[k + fnx], D[k + fnx + 1]];
              if (Math.max(...d4) <= 0 || Math.min(...d4) > 40) continue;
              const v00 = vOf(fi, fj);
              const v10 = vOf(fi + 1, fj);
              const v01 = vOf(fi, fj + 1);
              const v11 = vOf(fi + 1, fj + 1);
              idx.push(v00, v01, v10, v10, v01, v11);
            }
          }
        }
        if (idx.length) {
          const fg = new THREE.BufferGeometry();
          const nv = pos.length / 3;
          const nor = new Float32Array(nv * 3);
          for (let k = 0; k < nv; k++) {
            nor[k * 3 + 1] = 1;
          }
          fg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
          fg.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
          fg.setAttribute('aCoast', new THREE.Float32BufferAttribute(cst, 1));
          fg.setIndex(idx);
          fg.computeBoundingSphere();
          const fm = sm.clone();
          fm.onBeforeCompile = sm.onBeforeCompile;
          fm.customProgramCacheKey = sm.customProgramCacheKey;
          fm.polygonOffset = true;
          fm.polygonOffsetFactor = -2;
          fm.polygonOffsetUnits = -2;
          const f = new THREE.Mesh(fg, fm);
          f.name = 'psSeaFoam';
          sc.add(f);
          this.seaFoam = {verts: nv, tris: idx.length / 3};
        }
      }
    }
    for (let k = 0; k < NV; k++) {
      if (GH[k] < yLo) yLo = GH[k];
      if (GH[k] > yHi) yHi = GH[k];
    }
  }
  // The real mountains out to the horizon under the same haze, and the lakes
  // (js/realworld.js).
  if (REAL) {
    // Past the 20 m ring (3 km and more, deep in the haze) the ground's
    // colour is worked out per vertex as the terrain shader would (meadow,
    // forest floor, dry high grass, rock where steep; no cloud shadows) and
    // lit per vertex: the haze does the rest, as it does for the other
    // tracks' far ridges.
    const farMat = new THREE.MeshLambertMaterial({vertexColors: true});
    const FF = r4(P.forestFloor);
    const DY = r4(P.gDry);
    const RK = r4(P.rock);
    const RL = r4(P.rockLight);
    const CN = r4(CANOPY);
    const CA = r4(CANOPY_AUT);
    // Where the 20 m ring's land cover reaches (its overlap with these
    // rings), its forest is the canopy, as the terrain shader draws it that
    // far off; beyond, the noise's forest floor.
    const R0 = RW.rings[0];
    const ALT = RW.alt;
    const farColour = (x, y, z, ny, out) => {
      groundColJS(x, z, out);
      const fc = RW.farCover(x, z);
      const fo = fc >= 1 && fc <= 3 ? 1 : 0;
      const f = x >= R0.x0 && x <= R0.x1 && z >= R0.z0 && z <= R0.z1 && R0.c ?
          0 :
          smoothstep(0.22, 0.5, forestJS(x, z)) * 0.55;
      const dr = smoothstep(230, 360, y + nA(x * 0.01, z * 0.01) * 40) * 0.55 *
          (1 - fo);
      const st = smoothstep(0.5, 0.82, 1 - ny) * (1 - 0.8 * fo);
      const rk = 0.5 + 0.5 * nA(x * 0.09, z * 0.09);
      const au = smoothstep(0.3, 0.9, nA(x * 0.013 + 5, z * 0.013 - 2)) * 0.55;
      for (let k = 0; k < 3; k++) {
        let c = out[k] + (FF[k] - out[k]) * f;
        c += (DY[k] * 0.95 - c) * dr;
        c += (CN[k] + (CA[k] - CN[k]) * au - c) * fo * 0.85;
        out[k] = c + (RK[k] + (RL[k] - RK[k]) * rk - c) * st;
      }
      // Rock above the tree line, snow on the high peaks.
      alpineJS(x, z, ALT[0] + y * ALT[1], ny, fo, rk, out);
    };
    // Their snow and rock hold off part of the haze, the rock a little
    // greyer: aKeep per vertex (farColour's fourth and fifth values), read in
    // their own haze.
    farMat.onBeforeCompile = (sh) => {
      sh.vertexShader =
          sh.vertexShader
              .replace(
                  '#include <common>',
                  '#include <common>\nattribute vec2 aKeep; varying vec2 vKeep;')
              .replace(
                  '#include <begin_vertex>',
                  '#include <begin_vertex>\n  vKeep = aKeep;');
      sh.fragmentShader =
          sh.fragmentShader
              .replace(
                  '#include <common>', '#include <common>\nvarying vec2 vKeep;')
              .replace(
                  '#include <fog_fragment>', hazeKeep('vKeep.x', 'vKeep.y'));
    };
    farMat.customProgramCacheKey = () => 'ps-farkeep';
    sc.add(RW.farMesh(
        terrainMat(tm.userData.box, K.wet, 'ring', ALT),
        {mat: farMat, colour: farColour, keep: true}));
    this.farClip = RW.farReach;
    const wm = new THREE.MeshStandardMaterial({
      color: P.water,
      roughness: 0.22,
      metalness: 0,
      envMap: this.env,
      envMapIntensity: 0.9,
    });
    for (const m of RW.waterMeshes(wm)) {
      sc.add(m);
    }
  }

  // ---- The far shadow map: the whole finely modelled ground in one map,
  // drawn once (see 'shadows that stand still' near the top of this file).
  // A second sun of no brightness carries it; the shader reads it as the
  // sun's shadow beyond the near map.
  {
    const z = SUN.clone();
    const r = new THREE.Vector3()
                  .crossVectors(new THREE.Vector3(0, 1, 0), z)
                  .normalize();
    const u = new THREE.Vector3().crossVectors(z, r);
    const v = new THREE.Vector3();
    let r0 = 1e9;
    let r1 = -1e9;
    let u0 = 1e9;
    let u1 = -1e9;
    let z0 = 1e9;
    let z1 = -1e9;
    for (const x of [gx0, gx1]) {
      for (const zz of [gz0, gz1]) {
        for (const y of [yLo - 4, yHi + 34]) {
          v.set(x, y, zz);
          const a = v.dot(r);
          const b = v.dot(u);
          const d = v.dot(z);
          r0 = Math.min(r0, a);
          r1 = Math.max(r1, a);
          u0 = Math.min(u0, b);
          u1 = Math.max(u1, b);
          z0 = Math.min(z0, d);
          z1 = Math.max(z1, d);
        }
      }
    }
    const maxT = this.renderer.capabilities.maxTextureSize || 4096;
    const fw = Math.min(maxT, TR ? 2048 : QL === 2 ? 8192 : 4096);
    const fh = fw / 2;
    // Trash: no near map at all. The sun itself carries this map: one shadow
    // lookup per pixel and no shadow pass while riding (it never moves, so it
    // never shimmers). The bikes throw none; the contact shade under the
    // tyres stays.
    const far = TR ? sun : new THREE.DirectionalLight(0xffffff, 0);
    far.castShadow = true;
    far.shadow.mapSize.set(fw, fh);
    if (TR) {
      this.placeNear = null;
      this.shadowR = Math.max(r1 - r0, u1 - u0) / 2;
    }
    const hw2 = (r1 - r0) / 2;
    const hh2 = (u1 - u0) / 2;
    const cr = (r0 + r1) / 2;
    const cu = (u0 + u1) / 2;
    Object.assign(far.shadow.camera, {
      left: -hw2,
      right: hw2,
      top: hh2,
      bottom: -hh2,
      near: 20,
      far: z1 - z0 + 60,
    });
    far.target.position.set(
        r.x * cr + u.x * cu + z.x * z0, r.y * cr + u.y * cu + z.y * z0,
        r.z * cr + u.z * cu + z.z * z0);
    far.position.copy(far.target.position).addScaledVector(z, z1 - z0 + 40);
    // A texel of this map is long on the ground (the sun stands low): lift
    // what is tested a little off the surface, so flat ground never shadows
    // itself.
    far.shadow.bias = -0.5 / (z1 - z0 + 40);
    far.shadow.normalBias = 2.2 * Math.max(2 * hw2 / fw, 2 * hh2 / fh);
    far.shadow.autoUpdate = false;
    far.shadow.needsUpdate = true;
    sc.add(far);
    sc.add(far.target);
    far.target.updateMatrixWorld();
    far.updateMatrixWorld();
    this.farShadow = far;
    this.shadowInfo = {
      near: [SM, +(NR * 2 / SM).toFixed(3)],
      far: [fw, fh, +(2 * hw2 / fw).toFixed(3), +(2 * hh2 / fh).toFixed(3)],
      box: [Math.round(2 * hw2), Math.round(2 * hh2), Math.round(z1 - z0)],
    };
  }

  // ---- Clouds: a few low-poly banks far out above the ridges, flat
  // underneath, lit from the sun's side. They are real shapes standing in the
  // distance (the ridges cover them properly) and drift very slowly round the
  // valley.
  {
    const crng = AX.RNG(4711);
    const grp = new THREE.Group();
    grp.position.set(cx, 0, cz);
    grp.name = 'psClouds';
    const y0 = t.planeH(cx, cz);
    const pos = [];
    const nor = [];
    const blob = (bx, by, bz, rx, ry, rz) => {
      const g = new THREE.IcosahedronGeometry(1, 1);
      const q = g.index ? g.toNonIndexed() : g;
      const a = q.attributes.position;
      const o = crng() * 40;
      for (let k = 0; k < a.count; k++) {
        let x = a.getX(k);
        let y = a.getY(k);
        let z = a.getZ(k);
        const f = 1 + 0.14 * nA(x * 2.1 + o, z * 2.1 + y * 1.3);
        // Cut flat below.
        x *= rx * f;
        z *= rz * f;
        y = Math.max(y * f, -0.28) * ry;
        pos.push(bx + x, by + y, bz + z);
      }
      if (q !== g) q.dispose();
      g.dispose();
    };
    const N_CLOUD = 13;
    for (let c = 0; c < N_CLOUD; c++) {
      const az = (c / N_CLOUD) * 6.283 + (crng() - 0.5) * 0.4;
      const R = 3100 + crng() * 1500;
      const alt = y0 + 1050 + crng() * 750;
      const W = (420 + crng() * 480) * K.cloud.w;
      const H = W * (0.2 + crng() * 0.09) * K.cloud.h;
      const ox = Math.cos(az) * R;
      const oz = Math.sin(az) * R;
      const tx = -Math.sin(az);
      const tz = Math.cos(az);
      const n = 4 + Math.floor(crng() * 4);
      for (let k = 0; k < n; k++) {
        const u = n > 1 ? k / (n - 1) - 0.5 : 0;
        const mid = 1 - Math.abs(u) * 1.5;
        const r = W * (0.2 + 0.16 * crng()) * (0.6 + 0.6 * mid);
        blob(
            ox + tx * u * W * 1.5 + Math.cos(az) * (crng() - 0.5) * 120, alt,
            oz + tz * u * W * 1.5 + Math.sin(az) * (crng() - 0.5) * 120,
            r * 1.25, H * (0.55 + 0.75 * mid) * (0.8 + crng() * 0.4), r);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    // gf: the sky's numbers, written into the shader as GLSL floats.
    const KC = K.cloud;
    const gf = (x) => (Number.isInteger(x) ? x.toFixed(1) : String(x));
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
      fog: false,
      uniforms: {
        uLit: {value: K.cloudLit},
        uShade: {value: K.cloudShade},
        uWarm: {value: K.hazeWarm},
        uCool: {value: K.hazeCool},
      },
      vertexShader:
          'varying vec3 vN; varying vec3 vW; void main(){ vN = normalize(mat3(modelMatrix) * normal); vW = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader:
          `uniform vec3 uLit; uniform vec3 uShade; uniform vec3 uWarm; uniform vec3 uCool; varying vec3 vN; varying vec3 vW;
          void main(){ vec3 n = normalize(vN), d = normalize(vW - cameraPosition);
            float l = dot(n, ${SUNV}) * 0.75 + n.y * 0.45;
            vec3 c = mix(uShade, uLit, smoothstep(${gf(KC.edge[0])}, ${
              gf(KC.edge[1])}, l));
            float sd = clamp(dot(d, ${SUNV}) * 0.5 + 0.5, 0.0, 1.0);
            c = mix(c, mix(uCool, uWarm, pow(sd, 1.7)), ${gf(KC.haze[0])} + ${
              gf(KC.haze
                     [1])} * (1.0 - smoothstep(0.1, 0.4, d.y)));      // lower in the sky: deeper in the haze
            gl_FragColor = vec4(c, 1.0);
            #include <tonemapping_fragment>
            #include <encodings_fragment>
          }`,
    }));
    m.renderOrder = -7;
    m.frustumCulled = false;
    grp.add(m);
    sc.add(grp);
    this.cloudBanks = grp;
  }

  // instanced copies of geo, one mesh per cell x cell [m] square of the
  // items [x, y, z, ry, s]; returns how many it placed.
  // rr: a real road's dressing tints with random numbers of its own, so
  // nothing after it moves. name: names its meshes. colOf(item): each
  // instance's colour from the item itself instead of a random grey tint
  // (then no random number is drawn). cast false: they throw no shadow
  const instChunks0 = (geo, mat, list, cell, rr, name, colOf, cast) => {
    const rnd = rr || rng;
    const groups = new Map();
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const sv = new THREE.Vector3(1, 1, 1);
    const pv = new THREE.Vector3();
    const c = new THREE.Color();
    for (const it of list) {
      const k = Math.floor(it[0] / cell) + ',' + Math.floor(it[2] / cell);
      (groups.get(k) || groups.set(k, []).get(k)).push(it);
    }
    let n = 0;
    for (const [, L] of groups) {
      let x0 = 1e9;
      let x1 = -1e9;
      let y0 = 1e9;
      let y1 = -1e9;
      let z0 = 1e9;
      let z1 = -1e9;
      for (const [x, y, z] of L) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
        z0 = Math.min(z0, z);
        z1 = Math.max(z1, z);
      }
      const im = new THREE.InstancedMesh(
          shareGeo(
              geo, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2,
              Math.hypot(x1 - x0, y1 - y0 + 2, z1 - z0) / 2 + 2),
          mat, L.length);
      L.forEach((it, k) => {
        const [x, y, z, ry, s] = it;
        q.setFromAxisAngle(up, ry);
        sv.set(s, s, s);
        m4.compose(pv.set(x, y, z), q, sv);
        im.setMatrixAt(k, m4);
        im.setColorAt(
            k, colOf ? c.copy(colOf(it)) : c.setHSL(0, 0, 0.88 + rnd() * 0.2));
      });
      im.instanceMatrix.needsUpdate = true;
      im.instanceColor.needsUpdate = true;
      im.castShadow = cast !== false;
      im.receiveShadow = true;
      if (name) im.name = name;
      sc.add(im);
      n += L.length;
    }
    return n;
  };
  // ---- road: one ribbon from barrier to barrier, asphalt, lines and
  // shoulders drawn in the shader. On the circuit it ends just past the kerbs
  // (or a hand's width past the white line where there is none): runoff is
  // ground
  const yaw = (i) => t.yaw[i];
  // the dirt's wear map belongs to the circuit that has the dirt; only the
  // ridden one's wheels write to it
  const DT = LOOP ? (t.def.dirt ? t : XT && XT.def.dirt ? XT : null) : null;
  const DW = DT ? dirtWear(DT, 2 * (hw + 0.4)) : null;
  // (dirtWear: also when the dirt is the partner's road, seen but not ridden;
  // it is reset with every race all the same)
  this.dirtFx = DW && DT === t ? DW : null;
  this.dirtWear = DW;
  // after the rain: the road's graphics level and the bikes' mirror (its
  // uniforms, set where the bikes are drawn); null when dry
  const WR = K.wet ? {
    q: TR  ? 'trash' :
        UL ? 'ultra' :
             this.q,
    K,
    mir: {
      uMirror: {value: null},
      uMirrorD: {value: null},
      uMirrorOn: {value: 0},
      uMirrorPx: {value: new THREE.Vector4(1, 1, 1, 1)},
      uMirrorP: {value: new THREE.Vector4(1, 1, 0.3, 9000)},
      uMirrorQ: {value: new THREE.Vector4()},
      uMirrorC: {
        value:
            Array.from({length: MIRB}, () => new THREE.Vector4(0, 0, -1e5, 0)),
      },
      uMirrorA: {value: Array.from({length: MIRB}, () => new THREE.Vector3())},
    },
  } :
                     null;
  this.roadMirror = WR && WR.mir;
  // ... and where the water gathers on it: the dips, where the road lies
  // lower than its mean over 20 m either way (0 ... 1)
  const dips = (tt) => {
    const n = tt.n;
    const W = Math.round(20 / tt.ds);
    const d = new Float32Array(n);
    const at = (i) =>
        tt.py[tt.open ? Math.min(n - 1, Math.max(0, i)) : ((i % n) + n) % n];
    let sum = 0;
    for (let k = -W; k <= W; k++) {
      sum += at(k);
    }
    for (let i = 0; i < n; i++) {
      d[i] = smoothstep(0.05, 0.5, sum / (2 * W + 1) - tt.py[i]);
      sum += at(i + W + 1) - at(i - W);
    }
    return d;
  };
  const DP = WR ? dips(t) : null;
  // a circuit with an apron (def.apron): behind the kerb (or from the road's
  // edge where there is none) the ribbon runs on over it, the apron drawn as
  // wide as the physics has it (apronW, which eases in and out over 15 m
  // itself) out to its end + 5 cm. Where no kerb stands, the apron covers the
  // strip a kerb would take too (kerbW); that strip eases in over apronW's
  // first 3 m, so the ribbon's edge never jumps 1.35 m from one sample to the
  // next. apD: the apron as drawn, from the kerb's edge
  const APR = LOOP && !REAL && !!t.def.apron && !!t.apronW;
  const apD = (sd, i) => {
    const a = t.apronW[sd][i];
    return !(a > 0) ? 0 : t.kerb[sd][i] ? a : a + t.kerbW * smoothstep(0, 3, a);
  };
  // a look with sand (the canyon): its drifts (sandDrifts), per sample and
  // side how much (each eased in and out over a third of its length, at most
  // 12 m), for the ribbon's aSd; with the racing line's offset (the tyres
  // sweep the sand from it)
  const SDL = LOOP && !REAL && LK && LK.sand ? LK.sand : null;
  const SDZ = SDL ? sandDrifts(t, SDL) : null;
  this.sandZones = SDZ;  // (for the checks and the screenshots)
  const sdAt = (sd, i) => {
    let v = 0;
    const sm = i * t.ds;
    for (const z of SDZ) {
      if (z.sd === sd && sm > z.s0 && sm < z.s1) {
        const e = Math.min(12, (z.s1 - z.s0) / 3);
        v = Math.max(
            v,
            z.a * smoothstep(z.s0, z.s0 + e, sm) *
                (1 - smoothstep(z.s1 - e, z.s1, sm)));
      }
    }
    return v;
  };
  {
    const pos = [];
    const rdA = [];
    const nor = [];
    const idx = [];
    const kb = [];
    const wd = [];
    const apA = [];
    const sdA = [];
    let s = 0;
    // (a circuit: how far out the ribbon reaches per sample and side, for its
    // edge skirt below)
    const EL =
        LOOP && !REAL ? [new Float32Array(N), new Float32Array(N)] : null;
    // a real road: the asphalt to 15 cm past its edge whatever stands beside
    // it (between the edge and a barrier the bikes ride the ground, the drape
    // of js/realworld.js); those 15 cm are laid onto the ground (groundAt).
    // No wider: the ground can rise or fall away steeply there, and a
    // straight line across would stand centimetres off the ground the wheels
    // ride
    // where a parking bay runs on to the road (a lay-by's road side, a lot's
    // apron: js/realworld.js bayOutline), that side is open (aKb.x left, .y
    // right): the ribbon's 15 cm past the edge is asphalt like the bay, not
    // the lighter shoulder, and the edge line is broken over the mouth (a
    // metre painted, a metre left out), as where a lay-by or a car park
    // leaves the road
    const open = [new Float32Array(N), new Float32Array(N)];
    if (REAL && RW.parkingOutlines) {
      for (const b of RW.parkingOutlines(t)) {
        for (const [x, z, o] of b.O) {
          if (!o) continue;
          const j = t.nearest(x, z, -1);
          const l = t.lateral(j, x, z);
          if (Math.abs(l) <= hw + 0.15 && Math.abs(t.along(j, x, z)) <= 1.5) {
            open[l < 0 ? 0 : 1][j] = 1;
          }
        }
      }
      // (the samples either side too: between the outline's points, a metre
      // apart)
      for (const O of open) {
        const c = O.slice();
        for (let i = 0; i < N; i++) {
          if (c[i]) {
            if (i > 0) O[i - 1] = 1;
            if (i < N - 1) O[i + 1] = 1;
          }
        }
      }
    }
    if (REAL) {
      for (let i = 0, CS = [-hw - 0.15, -hw, hw, hw + 0.15], NC = CS.length;
           i < N; i++) {
        const nx = t.nx[i];
        const nz = t.nz[i];
        const y = t.py[i] + 0.02;
        if (i) s += Math.hypot(t.px[i] - t.px[i - 1], t.pz[i] - t.pz[i - 1]);
        for (const d of CS) {
          pos.push(
              t.px[i] + nx * d, Math.abs(d) > hw ? t.groundAt(i, d) + 0.02 : y,
              t.pz[i] + nz * d);
          rdA.push(d, s);
          nor.push(0, 1, 0);
          kb.push(open[0][i], open[1][i], 0);
          if (DP) wd.push(DP[i]);
        }
        if (i) {
          const a = (i - 1) * NC;
          for (let c = 0; c < NC - 1; c++) {
            idx.push(
                a + c, a + c + 1, a + c + NC, a + c + 1, a + c + NC + 1,
                a + c + NC);
          }
        }
      }
    }
    // a circuit's ribbon is cut into RC strips along the road, not drawn as
    // one quad from edge to edge. Two cross-sections in a bend are not
    // parallel; on a grade they lie at different heights, and such a quad is
    // not flat: its two triangles part from the surface the bikes ride
    // (roadY: level along each line through the bend's centre) by up to a
    // fraction of the quad's width x the step in height. On Il Tuffo (17 %, a
    // tight bend, the ribbon 20 m wide with its apron) by 2.3 cm, once a
    // metre: the tyre marks laid 1.1 cm over the road went under the asphalt
    // there, in dashes. Strips at most 2 m wide part from it by ~0.2 cm. On
    // the level the strips lie in the same plane as the one quad did
    // how far the ribbon reaches out on either side of sample i [left,
    // right], and the apron as drawn there [left, right]
    const reach = (i) => {
      let L0 = t.bar[0][i] + (t.barType[0][i] === 2 ? 0.05 : 0.3);
      let L1 = t.bar[1][i] + (t.barType[1][i] === 2 ? 0.05 : 0.3);
      let a0 = 0;
      let a1 = 0;
      if (LOOP) {
        L0 = t.kerb[0][i] ? t.kerbEdge(0, i) + 0.05 : hw + 0.35;
        L1 = t.kerb[1][i] ? t.kerbEdge(1, i) + 0.05 : hw + 0.35;
      }
      if (APR) {
        a0 = apD(0, i);
        a1 = apD(1, i);
        if (a0 > 0) L0 = Math.max(L0, hw + t.kerbWd[0][i] + a0 + 0.05);
        if (a1 > 0) L1 = Math.max(L1, hw + t.kerbWd[1][i] + a1 + 0.05);
      }
      return [L0, L1, a0, a1];
    };
    let RC = 2;
    if (LOOP && !REAL) {
      for (let i = 0; i < N; i++) {
        const r = reach(i);
        RC = Math.max(RC, 1 + Math.ceil((r[0] + r[1]) / 2));
      }
    }
    if (!REAL) {
      for (let i = 0; i < N; i++) {
        const [L0, L1, ap0, ap1] = reach(i);
        const nx = t.nx[i];
        const nz = t.nz[i];
        const y = t.py[i] + 0.02;
        if (i) s += Math.hypot(t.px[i] - t.px[i - 1], t.pz[i] - t.pz[i - 1]);
        if (EL) {
          EL[0][i] = L0;
          EL[1][i] = L1;
        }
        // (k0, k1: how wide each side's kerb is, 0: none)
        const dt = LOOP ? dirtF(t, i) : 0;
        const k0 = LOOP ? t.kerbWd[0][i] : 0;
        const k1 = LOOP ? t.kerbWd[1][i] : 0;
        const sa0 = SDZ ? sdAt(0, i) : 0;
        const sa1 = SDZ ? sdAt(1, i) : 0;
        // left edge to right edge, RC vertices evenly across
        for (let c = 0; c < RC; c++) {
          const d = c === RC - 1 ? L1 : -L0 + (L0 + L1) * c / (RC - 1);
          pos.push(t.px[i] + nx * d, y, t.pz[i] + nz * d);
          rdA.push(d, s);
          nor.push(0, 1, 0);
          kb.push(k0, k1, dt);
          if (APR) apA.push(ap0, ap1);
          if (DP) wd.push(DP[i]);
          if (SDZ) sdA.push(sa0, sa1, t.ld[i]);
        }
        // wound to face up: the road takes the sun and the shadows that fall on
        // it
        if (i) {
          const a = (i - 1) * RC;
          for (let c = 0; c < RC - 1; c++) {
            idx.push(
                a + c, a + c + 1, a + c + RC, a + c + 1, a + c + RC + 1,
                a + c + RC);
          }
        }
      }
    }
    // close the lap: one more cross-section on top of the first, at the full
    // lap distance
    if (LOOP) {
      s += Math.hypot(t.px[0] - t.px[N - 1], t.pz[0] - t.pz[N - 1]);
      for (let c = 0; c < RC; c++) {
        pos.push(pos[c * 3], pos[c * 3 + 1], pos[c * 3 + 2]);
        rdA.push(rdA[c * 2], s);
        nor.push(0, 1, 0);
        kb.push(kb[c * 3], kb[c * 3 + 1], kb[c * 3 + 2]);
        if (DP) wd.push(wd[c]);
        if (APR) apA.push(apA[c * 2], apA[c * 2 + 1]);
        if (SDZ) sdA.push(sdA[c * 3], sdA[c * 3 + 1], sdA[c * 3 + 2]);
      }
      const a = (N - 1) * RC;
      for (let c = 0; c < RC - 1; c++) {
        idx.push(
            a + c, a + c + 1, a + c + RC, a + c + 1, a + c + RC + 1,
            a + c + RC);
      }
    }
    this.lapLen = s;
    // (userData.cols: vertices per cross-section, read by
    // tools/circuit/edge.check.js, marks.check.js)
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('aRd', new THREE.Float32BufferAttribute(rdA, 2));
    g.setAttribute('aKb', new THREE.Float32BufferAttribute(kb, 3));
    g.setIndex(idx);
    g.userData.cols = REAL ? 4 : RC;
    if (DP) g.setAttribute('aWd', new THREE.Float32BufferAttribute(wd, 1));
    if (APR) g.setAttribute('aAp', new THREE.Float32BufferAttribute(apA, 2));
    if (SDZ) g.setAttribute('aSd', new THREE.Float32BufferAttribute(sdA, 3));
    const m = new THREE.Mesh(
        g,
        roadMat(
            hw, LOOP, KW, s, DT === t ? DW : null, WR, REAL ? [6, 18] : null,
            APR, SDZ ? {col: PQ.gDry, wind: SDL.wind} : null));
    m.receiveShadow = true;
    m.name = 'psRoad';
    sc.add(m);
    // (the partner's ribbon edges as drawn, for its edge skirt below)
    const XE = XT ? {
      L: [new Float32Array(XT.n), new Float32Array(XT.n)],
      y: [new Float32Array(XT.n), new Float32Array(XT.n)],
      on: new Uint8Array(XT.n),
    } :
                    null;
    // the partner's own road: only where it leaves the ridden circuit, a
    // centimetre lower, drawn under it where they meet
    if (XT) {
      // (and without an apron: the Waldring's, seen from its Motard loop
      // beyond the barriers, ends at its kerbs; grass behind them, its gravel
      // where it is)
      const p2 = [];
      const r2 = [];
      const n2 = [];
      const i2 = [];
      const k2 = [];
      const w2 = [];
      const DX = WR ? dips(XT) : null;
      let s2 = 0;
      let rows = 0;
      let prev = false;
      // left out only where the partner runs on the ridden road itself (same
      // line, same direction). Where it turns off, its road carries on into
      // the ridden one and ends under it, so the two meet without a gap
      const KP = new Uint8Array(XT.n);
      for (let i = 0; i < XT.n; i++) {
        const j = t.nearest(XT.px[i], XT.pz[i], -1);
        const lat = t.lateral(j, XT.px[i], XT.pz[i]);
        const al = t.along(j, XT.px[i], XT.pz[i]);
        // only where the two lines are one: where they part, the partner's
        // edge tapers out from under the ridden one's (cut at 1.2 m it stood
        // out as a step)
        KP[i] = Math.abs(al) < 2.5 && Math.abs(lat) < 0.15 &&
                Math.abs(XT.tx[i] * t.tx[j] + XT.tz[i] * t.tz[j]) > 0.995 ?
            0 :
            1;
      }
      const KEEP = new Uint8Array(XT.n);
      for (let i = 0; i < XT.n; i++) {
        for (let o = -3; o <= 3; o++) {
          if (KP[(i + o + XT.n) % XT.n]) KEEP[i] = 1;
        }
      }
      for (let i = 0; i < XT.n; i++) {
        if (i) {
          s2 += Math.hypot(XT.px[i] - XT.px[i - 1], XT.pz[i] - XT.pz[i - 1]);
        }
        if (!KEEP[i]) {
          prev = false;
          continue;
        }
        const L0 = XT.kerb[0][i] ? XT.kerbEdge(0, i) + 0.05 : hw + 0.35;
        const L1 = XT.kerb[1][i] ? XT.kerbEdge(1, i) + 0.05 : hw + 0.35;
        const nx = XT.nx[i];
        const nz = XT.nz[i];
        const dt = dirtF(XT, i);
        const xl = XT.px[i] - nx * L0;
        const zl = XT.pz[i] - nz * L0;
        const xr = XT.px[i] + nx * L1;
        const zr = XT.pz[i] + nz * L1;
        const yl = xY(i, xl, zl) - 0.012;
        const yr = xY(i, xr, zr) - 0.012;
        p2.push(xl, yl, zl, xr, yr, zr);
        r2.push(-L0, s2, L1, s2);
        n2.push(0, 1, 0, 0, 1, 0);
        XE.L[0][i] = L0;
        XE.L[1][i] = L1;
        XE.y[0][i] = yl;
        XE.y[1][i] = yr;
        XE.on[i] = 1;
        k2.push(
            XT.kerbWd[0][i], XT.kerbWd[1][i], dt, XT.kerbWd[0][i],
            XT.kerbWd[1][i], dt);
        if (DX) w2.push(DX[i], DX[i]);
        if (prev) {
          const a = (rows - 1) * 2;
          i2.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        }
        rows++;
        prev = true;
      }
      const gx = new THREE.BufferGeometry();
      gx.setAttribute('position', new THREE.Float32BufferAttribute(p2, 3));
      gx.setAttribute('normal', new THREE.Float32BufferAttribute(n2, 3));
      gx.setAttribute('aRd', new THREE.Float32BufferAttribute(r2, 2));
      gx.setAttribute('aKb', new THREE.Float32BufferAttribute(k2, 3));
      gx.setIndex(i2);
      if (DX) gx.setAttribute('aWd', new THREE.Float32BufferAttribute(w2, 1));
      const mx = roadMat(hw, LOOP, KW, 1e6, DT === XT ? DW : null, WR);
      mx.polygonOffsetFactor = -1;
      mx.polygonOffsetUnits = -1;
      const rm = new THREE.Mesh(gx, mx);
      rm.receiveShadow = true;
      rm.name = 'psRoadPartner';
      sc.add(rm);
    }
    // an earth skirt below the shoulder on the open side, so you never look
    // under the road edge
    const sp = [];
    const sr = [];
    const si = [];
    let rows = 0;
    for (const sd of [0, 1]) {
      const sg = sd ? 1 : -1;
      let prev = false;
      for (let i = 0; i < N; i++) {
        // (a real road's verge is the drape)
        const on = !LOOP && !REAL && t.barType[sd][i] !== 2 &&
            !(Math.abs(i - sIdx) < 13);
        if (on) {
          const L = t.bar[sd][i] + 0.3;
          const nx = t.nx[i] * sg;
          const nz = t.nz[i] * sg;
          const y = t.py[i];
          sp.push(
              t.px[i] + nx * L, y + 0.0, t.pz[i] + nz * L,
              t.px[i] + nx * (L + 0.7), y - 1.2, t.pz[i] + nz * (L + 0.7));
          sr.push(1.5, 1.5);
          if (prev) {
            const a = (rows - 1) * 2;
            if (sd) {
              si.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
            } else {
              si.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
            }
          }
          rows++;
        }
        prev = on;
      }
    }
    // a circuit: its ribbon is a sheet 2 cm over the centre line's height,
    // and the fine ground beside and under it lies 5-14 cm lower (the road
    // bed, py - 0.12, kept under the ribbon so the 2 m triangles never poke
    // through the asphalt); on Il Tuffo's 17 % drop it was up to 36 cm while
    // the bed under the ribbon took the lowest sample within 1.5 m along
    // (see the fine ground's corridor above). The earth skirt above is the
    // open roads' only, so without this, from a low eye you looked into the
    // slot under the asphalt. Here the earth runs on from the ribbon's edge
    // itself, out over SKW and down to SKD under the drawn
    // ground there: a low shoulder of the same ground (its aRoad counted as
    // the corridor's GR counts it), never a gap (tools/circuit/edge.check.js)
    // (sk0: where the circuit skirt's vertices start)
    const sgv = [];
    const sk0 = sp.length;
    if (EL) {
      const SKW = 0.5;
      const SKD = 0.06;
      // one cross-section of the skirt: the ribbon's edge (L out from track
      // T's sample i on side sd, at height y), and w further out SKD under
      // the drawn ground. ref: where the ground's own aRoad counts from on
      // that side
      const row = (T, i, sd, L, y, ref, w) => {
        const sg = sd ? 1 : -1;
        const nx = T.nx[i] * sg;
        const nz = T.nz[i] * sg;
        const xb = T.px[i] + nx * (L + w);
        const zb = T.pz[i] + nz * (L + w);
        sp.push(
            T.px[i] + nx * L, y, T.pz[i] + nz * L, xb,
            Math.min(surf(xb, zb).y, y - 0.05) - SKD, zb);
        sr.push(L - ref, L + w - ref);
        sgv.push(-9, -9);
      };
      // (wound to face up and out)
      const quad = (sd) => {
        const a = (rows - 1) * 2;
        if (sd) {
          si.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        } else {
          si.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
        }
      };
      // the partner's road drawn at (x, z) (its quad between two drawn rows):
      // where it leaves the ridden one it lies right by the ridden edge,
      // about 3 cm lower (a centimetre under the ridden plane). There the
      // ridden skirt drops at once (5 cm out), under that asphalt, not over
      // it, eased over 3 rows either way so its foot never jumps
      const onX = XE ? (x, z) => {
        const j = XT.nearest(x, z, -1);
        const k = XT.along(j, x, z) >= 0 ? j : (j - 1 + XT.n) % XT.n;
        const k1 = (k + 1) % XT.n;
        if (!XE.on[k] || !XE.on[k1]) return false;
        const l = XT.lateral(j, x, z);
        const sd = l < 0 ? 0 : 1;
        return Math.abs(l) < Math.min(XE.L[sd][k], XE.L[sd][k1]);
      } : () => false;
      const SW = [new Float32Array(N).fill(SKW), new Float32Array(N).fill(SKW)];
      if (XE) {
        for (const sd of [0, 1]) {
          const sg = sd ? 1 : -1;
          const cov = new Uint8Array(N);
          for (let i = 0; i < N; i++) {
            const d = EL[sd][i] + 0.1;
            cov[i] =
                onX(t.px[i] + t.nx[i] * sg * d, t.pz[i] + t.nz[i] * sg * d) ?
                1 :
                0;
          }
          for (let i = 0; i < N; i++) {
            for (let o = -3; o <= 3; o++) {
              if (cov[(i + o + N) % N]) {
                SW[sd][i] = Math.min(
                    SW[sd][i], SKW - (SKW - 0.05) * (1 - Math.abs(o) / 4));
              }
            }
          }
        }
      }
      // (k = N: the first sample again, closing the lap)
      for (const sd of [0, 1]) {
        for (let k = 0; k <= N; k++) {
          const i = k % N;
          const ref = vergeRef(t, sd, i) +
              (t.def.apron && t.apronW && t.apronW[sd][i] > 0 ?
                   t.apronW[sd][i] :
                   0);
          row(t, i, sd, EL[sd][i], t.py[i] + 0.02, ref, SW[sd][i]);
          if (k) quad(sd);
          rows++;
        }
      }
      // the partner's own road has the same edge: its skirt too, wherever its
      // ribbon is drawn
      if (XE) {
        for (const sd of [0, 1]) {
          let prev = false;
          for (let i = 0; i < XT.n; i++) {
            if (!XE.on[i]) {
              prev = false;
              continue;
            }
            row(XT, i, sd, XE.L[sd][i], XE.y[sd][i], vergeRef(XT, sd, i), SKW);
            if (prev) quad(sd);
            rows++;
            prev = true;
          }
        }
      }
    }
    const sg2 = new THREE.BufferGeometry();
    sg2.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
    sg2.setAttribute('aRoad', new THREE.Float32BufferAttribute(sr, 1));
    sg2.setIndex(si);
    sg2.computeVertexNormals();
    if (REAL) {
      sg2.setAttribute(
          'aFor',
          new THREE.Float32BufferAttribute(new Float32Array(sr.length), 1));
      sg2.setAttribute(
          'aRock',
          new THREE.Float32BufferAttribute(new Float32Array(sr.length), 1));
    }
    if (EL) {
      // (no gravel on it)
      sg2.setAttribute('aGrav', new THREE.Float32BufferAttribute(sgv, 1));
      // shaded as the ground it runs into, not as the slope it is: each
      // cross-section takes the ground's normal at its foot (over 2 m, as the
      // fine grid's vertex normals are), so the shoulder does not stand out
      // as a lighter or darker band
      const NA = sg2.attributes.normal;
      for (let v = sk0 / 3; v < NA.count; v += 2) {
        const x = sp[v * 3 + 3];
        const z = sp[v * 3 + 5];
        const hx = (surf(x + 1, z).y - surf(x - 1, z).y) / 2;
        const hz = (surf(x, z + 1).y - surf(x, z - 1).y) / 2;
        const l = Math.hypot(hx, 1, hz);
        NA.setXYZ(v, -hx / l, 1 / l, -hz / l);
        NA.setXYZ(v + 1, -hx / l, 1 / l, -hz / l);
      }
    }
    const sm = new THREE.Mesh(sg2, tm);
    sm.receiveShadow = true;
    if (EL) sm.name = 'psEdgeSkirt';
    sc.add(sm);
  }

  // ---- dry-stone retaining walls on the hill side, with the ground carried
  // over their top
  const stripGrass = [];
  const stripCov = new Set();
  const ckey = (x, z) => Math.floor(x) + ',' + Math.floor(z);
  // a real retaining wall's end bank runs out END_A x the wall's height + 0.3
  // m along the road, falling at least END_DROP m per m (below;
  // tools/realroad/test/ground.check.js trees uses the same 1.4 and 0.3)
  const END_A = 1.4;
  const END_DROP = 1.0;
  const covered = (x, z) => stripCov.has(ckey(x, z));
  {
    const face = {p: [], st: [], i: []};
    const cap = {p: [], i: []};
    const strip = {p: [], r: [], i: []};
    const back = {p: [], i: []};
    const capM = new THREE.MeshStandardMaterial({
      color: K.wet ? wetJS(P.cap, WET.stone) : P.cap,
      roughness: 0.95,
      side: THREE.DoubleSide,
    });
    const quadRow = (o, a, bq, flip) => {
      if (flip) {
        o.push(a, a + 1, bq, a + 1, bq + 1, bq);
      } else {
        o.push(a, bq, a + 1, a + 1, bq, bq + 1);
      }
    };
    // a triangle of o (vertex indices a, b, c) turned so its front faces away
    // from the point m (or along the direction m when dir)
    const outTri = (o, m, a, b, c, dir) => {
      const p = o.p;
      const A = a * 3;
      const B = b * 3;
      const C = c * 3;
      const ux = p[B] - p[A];
      const uy = p[B + 1] - p[A + 1];
      const uz = p[B + 2] - p[A + 2];
      const vx = p[C] - p[A];
      const vy = p[C + 1] - p[A + 1];
      const vz = p[C + 2] - p[A + 2];
      const nx = uy * vz - uz * vy;
      const ny = uz * vx - ux * vz;
      const nz = ux * vy - uy * vx;
      const wx = dir ? m[0] : (p[A] + p[B] + p[C]) / 3 - m[0];
      const wy = dir ? m[1] : (p[A + 1] + p[B + 1] + p[C + 1]) / 3 - m[1];
      const wz = dir ? m[2] : (p[A + 2] + p[B + 2] + p[C + 2]) / 3 - m[2];
      if (nx * wx + ny * wy + nz * wz >= 0) {
        o.i.push(a, b, c);
      } else {
        o.i.push(a, c, b);
      }
    };
    const NC = 6;
    // a real road's retaining wall ends in its pier and a bank: the ground
    // over the wall top (the strip's end row) comes down along the road to
    // the hillside, so nothing under the strip can be looked into. Each
    // column runs out BQ points to A = END_A x its height over the road + 0.3
    // m, never above the drawn ground there (RW.drawnAt: a straight bank
    // floated over a hollow hillside and showed a dark gap under it). Not 2.2
    // x: a 4 m wall's bank ran out 9 m along the road, a long flat slab with
    // a stone course under it. More columns than the strip's own (below). Its
    // front column stands on the wall's face line, and a stone wing (the
    // wall's face going on) closes it down to the road from the pier's side,
    // flush with its front, to where the bank meets the ground. Grass on the
    // bank where it stands above the hill
    const BQ = 8;
    const drawn =
        RW && RW.drawnAt ? (x, z) => RW.drawnAt(x, z) : (x, z) => surf(x, z).y;
    // (a wall's end that a rock run goes on from)
    const atRock = (sd, i, dir) =>
        i + dir >= 0 && i + dir < N && t.barType[sd][i + dir] === 3;
    const endBanks = (run, sd, s0) => {
      const sg = sd ? 1 : -1;
      for (const [r, dir] of [[0, -1], [run.length - 1, 1]]) {
        // (the pier and the rock close that end)
        if (atRock(sd, run[r], dir)) continue;
        const i = run[r];
        const base = strip.p.length / 3;
        const y = t.py[i];
        const nx = t.nx[i] * sg;
        const nz = t.nz[i] * sg;
        const bar = t.bar[sd][i];
        const ex = Math.cos(t.yaw[i]) * dir;
        const ez = Math.sin(t.yaw[i]) * dir;
        const G = [];
        let A0 = 0;
        let over0 = null;
        // its columns: the front one on the face line, the strip's own, and
        // more between them (three between the front and the next, one
        // between the others). Over the hollow a flat shoulder leaves between
        // the face line and the hillside behind it, a bank of the strip's
        // columns alone ran as one straight facet 1.6 m wide, standing up to
        // a metre over the ground there: a flat slab with a hard edge, seen
        // past the pier
        // (the front one on the wing's top, with the pier's front)
        const C0 = [];
        for (let k = 0; k < NC; k++) {
          const o = (s0 + r * NC + k) * 3;
          C0.push(k ? [strip.p[o], strip.p[o + 2], strip.p[o + 1]] : [
            t.px[i] + nx * (bar - 0.04),
            t.pz[i] + nz * (bar - 0.04),
            strip.p[o + 1],
          ]);
        }
        const COLS = [C0[0]];
        for (let k = 1; k < NC; k++) {
          const n = k === 1 ? 4 : 2;
          for (let m = 1; m <= n; m++) {
            const f = m / n;
            const a = C0[k - 1];
            const b = C0[k];
            COLS.push([
              a[0] + (b[0] - a[0]) * f,
              a[1] + (b[1] - a[1]) * f,
              a[2] + (b[2] - a[2]) * f,
            ]);
          }
        }
        const NB = COLS.length;
        for (let k = 0; k < NB; k++) {
          const [x0, z0, sy] = COLS[k];
          const A = Math.max(0, sy - y) * END_A + 0.3;
          const col = [];
          if (!k) A0 = A;
          const xe = x0 + ex * A;
          const ze = z0 + ez * A;
          const ye = Math.min(sy - 0.05, drawn(xe, ze) - 0.25);
          // the front column starts on the wall's face line at the pier too,
          // where the wing's top starts. From the strip's edge behind the cap
          // it ran diagonally behind the wing's top, and where the bank drops
          // steeply onto a verge past a tall wall's end a slot opened between
          // the two
          const xs = x0;
          const zs = z0;
          // over[q]: the highest drawn ground from step q on. The bank does
          // not go down into a dip the hillside makes and climbs out of
          // further along (the flat shoulder in front of a retaining wall
          // eases into the hill behind it, a trough at its end) but over it,
          // as high as the ground further on: a trough between the pier and a
          // bank rising past the wall's end showed as a slot at its foot.
          // A column behind the front one lies no lower than 20 cm under the
          // front's: where the ground past the end falls away from the road
          // behind a hump along the face line, a bank sunk with it left a
          // recess behind that line.
          // But over ground lower than the strip's end all along (a wall's
          // top over a meadow at its tapered end) it may stand over it as far
          // as it falls by END_DROP m per metre from the strip: held down to
          // that ground at once, its first step was a vertical face of earth
          // along the strip's end, grey as a cut. Not the front column: the
          // wing under it would run on as a tall stone triangle
          const over = new Float64Array(BQ + 2).fill(-Infinity);
          for (let q = BQ; q >= 1; q--) {
            over[q] = Math.max(
                over[q + 1],
                drawn(x0 + ex * A * q / BQ, z0 + ez * A * q / BQ) - 0.03,
                k ? over0[q] - 0.2 : -Infinity);
          }
          if (!k) over0 = over;
          for (let q = 0; q <= BQ; q++) {
            const f = q / BQ;
            const x = q ? x0 + ex * A * f : xs;
            const z = q ? z0 + ez * A * f : zs;
            const yy = q ?
                Math.min(
                    sy + (ye - sy) * f,
                    k ? Math.max(over[q], sy - END_DROP * A * f) : over[q]) :
                sy;
            strip.p.push(x, yy, z);
            strip.r.push(6);
            col.push([x, yy, z]);
          }
          G.push(col);
        }
        // (the bank faces away from the wall, up)
        const away = [ex, 0, ez];
        for (let k = 0; k < NB - 1; k++) {
          for (let q = 0; q < BQ; q++) {
            const a = base + k * (BQ + 1) + q;
            const b = a + 1;
            const c = a + BQ + 1;
            const d = c + 1;
            outTri(strip, [away[0], 1, away[2]], a, b, c, true);
            outTri(strip, [away[0], 1, away[2]], b, d, c, true);
            // grass on the bank, wherever it stands above the hill
            const P = [G[k][q], G[k][q + 1], G[k + 1][q], G[k + 1][q + 1]];
            const area = Math.hypot(P[2][0] - P[0][0], P[2][2] - P[0][2]) *
                Math.hypot(P[1][0] - P[0][0], P[1][2] - P[0][2]);
            for (let n = Math.round(area * 9); n > 0; n--) {
              const u = rng();
              const v = rng();
              const lp = (e) =>
                  lerp(lerp(P[0][e], P[1][e], v), lerp(P[2][e], P[3][e], v), u);
              const x = lp(0);
              const yy = lp(1);
              const z = lp(2);
              if (yy > surf(x, z).y + 0.02) {
                stripGrass.push([x, yy - 0.04, z]);
                stripCov.add(ckey(x, z));
              }
            }
          }
        }
        // the wing: stone on the wall's face line under the bank's front
        // column, from the road's ditch to its top, which runs under that
        // column (2 cm behind the line) from the pier on. Leaned back as the
        // wall's own top, it lay 16 cm behind the bank's front edge and, low
        // over the road where the bank comes down, the bank's underside
        // showed over it; at the pier its first quad twisted and faced back
        // toward the wall, seen from behind from far along the road past the
        // end
        // (AP: the pier's reach past the end, its a1 below)
        const f0 = face.p.length / 3;
        const AP = 0.55;
        const W8 = [];
        G[0].forEach(([, yy], q) => {
          const a = A0 * q / BQ;
          if (a > AP) {
            if (!W8.length) {
              const fq = AP / (A0 / BQ);
              const q0 = Math.floor(fq);
              const u = fq - q0;
              W8.push([
                AP,
                G[0][q0][1] + (G[0][Math.min(BQ, q0 + 1)][1] - G[0][q0][1]) * u,
              ]);
            }
            W8.push([a, yy]);
          }
        });
        // (flush with the pier's front, 6 cm before the face line: on the
        // line, the pier's sunlit side showed in front of it as a light
        // stripe down to the ground)
        W8.forEach(([a, yy]) => {
          const L0 = bar - 0.06;
          const L = bar - 0.04;
          face.p.push(
              t.px[i] + nx * L0 + ex * a, y - 0.45, t.pz[i] + nz * L0 + ez * a,
              t.px[i] + nx * L + ex * a, yy + 0.02, t.pz[i] + nz * L + ez * a);
          face.st.push(a, 0, a, yy + 0.47 - y);
        });
        for (let q = 0; q + 1 < W8.length; q++) {
          const a = f0 + q * 2;
          outTri(face, [-nx, 0, -nz], a, a + 1, a + 2, true);
          outTri(face, [-nx, 0, -nz], a + 1, a + 3, a + 2, true);
        }
      }
    };
    for (const sd of [0, 1]) {
      const sg = sd ? 1 : -1;
      let run = [];
      const flush = () => {
        if (run.length < 3) {
          run = [];
          return;
        }
        let along = 0;
        const f0 = face.p.length / 3;
        const c0 = cap.p.length / 3;
        const s0 = strip.p.length / 3;
        const b0 = back.p.length / 3;
        // a real road's wall on the valley side (its survey: wallHold 0) is a
        // parapet: it stands on the road's level, VT thick, stone on both
        // faces with a cap stone on top, and its back face reaches down to
        // the ground falling away behind it. No ground over its top. A
        // retaining wall (and every wall of the pass) holds the hillside as
        // below
        const V = REAL && !t.wallHold[sd][run[0]];
        const VT = 0.4;
        const foot = new Map();
        run.forEach((i, r) => {
          if (r) {
            along += Math.hypot(
                t.px[i] - t.px[run[r - 1]], t.pz[i] - t.pz[run[r - 1]]);
          }
          const nx = t.nx[i] * sg;
          const nz = t.nz[i] * sg;
          const y = t.py[i];
          const wh = t.wallH[sd][i];
          const bar = t.bar[sd][i];
          const top = y + wh;
          const lean = 0.06 * wh;
          const P2 = (L, h) => [t.px[i] + nx * L, h, t.pz[i] + nz * L];
          if (V) {
            let fy = y - 0.3;
            for (const d of [0.3, 1, 2]) {
              const q = P2(bar + VT + d, 0);
              fy = Math.min(fy, surf(q[0], q[2]).y - 0.3);
            }
            foot.set(i, fy);
            // (its road face reaches 15 cm under the drawn ground at its
            // foot: at a run's ends the ground there eases away from the
            // road's level, and a face ending at the road's level left a gap
            // under it)
            const qf = P2(bar - 0.02, 0);
            const fb = Math.min(y - 0.15, drawn(qf[0], qf[2]) - 0.15);
            face.p.push(
                ...P2(bar, fb), ...P2(bar, top), ...P2(bar + VT, top),
                ...P2(bar + VT, fy));
            face.st.push(along, 0, along, top - fb, along, top - fy, along, 0);
            cap.p.push(
                ...P2(bar - 0.05, top - 0.04), ...P2(bar - 0.05, top + 0.1),
                ...P2(bar + VT + 0.05, top + 0.1),
                ...P2(bar + VT + 0.05, top - 0.04));
            if (r) {
              const a = f0 + (r - 1) * 4;
              quadRow(face.i, a, a + 4, sd === 1);
              quadRow(face.i, a + 2, a + 6, sd === 1);
              const cA = c0 + (r - 1) * 4;
              for (let k = 0; k < 3; k++) {
                quadRow(cap.i, cA + k, cA + 4 + k, sd === 1);
              }
            }
            return;
          }
          face.p.push(...P2(bar, y - 0.45), ...P2(bar + lean, top));
          face.st.push(along, 0, along, wh + 0.45);
          // the wall's body, for shadows only (see below)
          for (const d of [0.5, 2.2]) {
            back.p.push(
                ...P2(bar + d, y - 0.8), ...P2(bar + lean + d, top + 0.04));
          }
          const cb = bar + lean + 0.55;
          cap.p.push(
              ...P2(bar + lean - 0.06, top - 0.04),
              ...P2(bar + lean - 0.06, top + 0.12), ...P2(cb, top + 0.12),
              ...P2(cb, top - 0.1));
          // ground over the wall top: from the cap back to 6 m behind the
          // wall, joining the grid exactly at its far edge
          const inside =
              (t.lk[i] > 0) === (sd === 1) && Math.abs(t.lk[i]) > 1e-4;
          const Lmax = Math.max(
              cb + 1.5,
              Math.min(bar + 6, inside ? 0.85 / Math.abs(t.lk[i]) : 99));
          for (let k = 0; k < NC; k++) {
            const f = k / (NC - 1);
            const L = cb - 0.05 + (Lmax - cb + 0.05) * f;
            const q = P2(L, 0);
            const g = surf(q[0], q[2]).y;
            const want = lerp(
                top + 0.06,
                Math.max(
                    g,
                    top + 0.06 +
                        (natAt(q[0], q[2]) - top) *
                            smoothstep(bar + 3, bar + 14, L)),
                smoothstep(0.15, 1, f));
            q[1] = k === NC - 1 ? g + 0.02 :
                                  Math.max(want, k ? g + 0.03 : top + 0.06);
            strip.p.push(...q);
            strip.r.push(k ? 6 : 2);
          }
          if (r) {
            const a = f0 + (r - 1) * 2;
            quadRow(face.i, a, a + 2, sd === 1);
            const bA = b0 + (r - 1) * 4;
            quadRow(back.i, bA, bA + 4, sd === 1);
            quadRow(back.i, bA + 2, bA + 6, sd === 1);
            const cA = c0 + (r - 1) * 4;
            for (let k = 0; k < 3; k++) {
              quadRow(cap.i, cA + k, cA + 4 + k, sd === 1);
            }
            const sA = s0 + (r - 1) * NC;
            for (let k = 0; k < NC - 1; k++) {
              quadRow(strip.i, sA + k, sA + NC + k, sd === 1);
            }
          }
        });
        // a pier closes each end of a wall: a stone block a little wider and
        // higher than the wall, with its own cap stone. It covers the open
        // end of the face and of the cap, so no wall can be looked into
        for (const [r, dir, u0] of [[0, -1, 0], [run.length - 1, 1, along]]) {
          const i = run[r];
          const nx = t.nx[i] * sg;
          const nz = t.nz[i] * sg;
          const ex = Math.cos(t.yaw[i]) * dir;
          const ez = Math.sin(t.yaw[i]) * dir;
          const y = t.py[i];
          const wh = t.wallH[sd][i];
          const bar = t.bar[sd][i];
          const lean = 0.06 * wh;
          let L1 = V ? bar + VT + 0.12 : bar + lean + 0.62;
          let a1 = 0.55;
          const L0 = bar - 0.06;
          const a0 = -0.22;
          const y0 = V ? foot.get(i) : y - 0.45;
          const y1 = y + wh + 0.1;
          // a real road's retaining wall that meets a rock face: its pier
          // reaches on to the rock's first row and back into the hillside (to
          // where the drawn ground there stands over the wall's top), a
          // buttress the rock rises behind: nothing between the two to look
          // into, and no bank on that side
          if (REAL && !V && atRock(sd, i, dir)) {
            const j = i + dir;
            const jx = t.nx[j] * sg;
            const jz = t.nz[j] * sg;
            a1 = 1.08;
            for (let L = bar + 0.5; L < bar + 4; L += 0.25) {
              L1 = L + 0.3;
              if (drawn(t.px[j] + jx * L, t.pz[j] + jz * L) >= y1 + 0.1) break;
            }
            L1 = Math.max(L1, bar + lean + 0.62);
          }
          const Cn =
              (L, a,
               h) => [t.px[i] + nx * L + ex * a, h, t.pz[i] + nz * L + ez * a];
          // on a real road each face of the box is turned outward, whichever
          // side and end it stands at (a face turned in showed its back). The
          // pass's walls keep their triangles as they were
          const quad = (o, mid, b, b1, b2, b3) => {
            if (REAL) {
              outTri(o, mid, b, b1, b2);
              outTri(o, mid, b1, b3, b2);
            } else {
              o.i.push(b, b1, b2, b1, b3, b2);
            }
          };
          const box = (o, Ls, Le, as, ae, hb, ht, st) => {
            const ring = [[Ls, as], [Ls, ae], [Le, ae], [Le, as]];
            const mid = Cn((Ls + Le) / 2, (as + ae) / 2, (hb + ht) / 2);
            let u = u0;
            for (let k = 0; k < 4; k++) {
              const [La, aa] = ring[k];
              const [Lb, ab] = ring[(k + 1) % 4];
              const len = Math.hypot(Lb - La, ab - aa);
              const b = o.p.length / 3;
              o.p.push(
                  ...Cn(La, aa, hb), ...Cn(La, aa, ht), ...Cn(Lb, ab, hb),
                  ...Cn(Lb, ab, ht));
              quad(o, mid, b, b + 1, b + 2, b + 3);
              if (st) st.push(u, 0, u, ht - hb, u + len, 0, u + len, ht - hb);
              u += len;
            }
            for (const h of [hb, ht]) {
              const b = o.p.length / 3;
              o.p.push(
                  ...Cn(Ls, as, h), ...Cn(Ls, ae, h), ...Cn(Le, as, h),
                  ...Cn(Le, ae, h));
              quad(o, mid, b, b + 1, b + 2, b + 3);
              if (st) st.push(u0, 0, u0, 0.6, u0 + 0.7, 0, u0 + 0.7, 0.6);
            }
          };
          box(face, L0, L1, a0, a1, y0, y1, face.st);
          box(cap, L0 - 0.07, L1 + 0.07, a0 - 0.07, a1 + 0.07, y1, y1 + 0.14,
              null);
        }
        if (V) {
          run = [];
          return;
        }
        // grass on the wall-top ground (sampled on the strip itself, so it
        // sits on it)
        for (let r = 1; r < run.length; r++) {
          for (let k = 0; k < NC - 1; k++) {
            const A = s0 + (r - 1) * NC + k;
            const B = A + 1;
            const Cc = A + NC;
            const D = Cc + 1;
            const sp = strip.p;
            const area =
                Math.hypot(
                    sp[Cc * 3] - sp[A * 3], sp[Cc * 3 + 2] - sp[A * 3 + 2]) *
                Math.hypot(
                    sp[B * 3] - sp[A * 3], sp[B * 3 + 2] - sp[A * 3 + 2]);
            const cnt = Math.round(area * 9 * (k === 0 ? 0.5 : 1));
            for (let c = 0; c < cnt; c++) {
              const u = rng();
              const v = rng();
              const lp = (o) =>
                  (sp[A * 3 + o] * (1 - u) + sp[B * 3 + o] * u) * (1 - v) +
                  (sp[Cc * 3 + o] * (1 - u) + sp[D * 3 + o] * u) * v;
              // (skipped where the hill is above the strip: the hill's own
              // grass covers it)
              const x = lp(0);
              const y = lp(1);
              const z = lp(2);
              if (surf(x, z).y > y + 0.06) continue;
              stripGrass.push([x, y - 0.04, z]);
            }
            for (let u = 0.05; u < 1; u += 0.15) {
              for (let v = 0.05; v < 1; v += 0.15) {
                const lp = (o) =>
                    (sp[A * 3 + o] * (1 - u) + sp[B * 3 + o] * u) * (1 - v) +
                    (sp[Cc * 3 + o] * (1 - u) + sp[D * 3 + o] * u) * v;
                stripCov.add(ckey(lp(0), lp(2)));
              }
            }
          }
        }
        // end walls: the cut slope shows as a little rock face where a wall
        // run starts and ends
        if (REAL) {
          endBanks(run, sd, s0);
          run = [];
          return;
        }
        for (const [r, dir] of [[0, -1], [run.length - 1, 1]]) {
          const i = run[r];
          const base = strip.p.length / 3;
          const y = t.py[i];
          const ex = Math.cos(t.yaw[i]) * dir;
          const ez = Math.sin(t.yaw[i]) * dir;
          const eb = [];
          for (let k = 0; k < NC; k++) {
            const o = (s0 + r * NC + k) * 3;
            const sy = strip.p[o + 1];
            const hgt = Math.max(0, sy - y);
            const bx = strip.p[o] + ex * (hgt * 2.2 + 0.3);
            const bz = strip.p[o + 2] + ez * (hgt * 2.2 + 0.3);
            const by = Math.min(sy - 0.05, surf(bx, bz).y - 0.25);
            strip.p.push(strip.p[o], sy, strip.p[o + 2], bx, by, bz);
            strip.r.push(6, 6);
            eb.push([strip.p[o], sy, strip.p[o + 2], bx, by, bz]);
          }
          // grass on the bank, wherever it stands above the hill
          for (let k = 0; k < NC - 1; k++) {
            const [ax, ay, az, bx, by, bz] = eb[k];
            const [cx2, cy2, cz2, dx, dy, dz] = eb[k + 1];
            const area =
                Math.hypot(bx - ax, bz - az) * Math.hypot(cx2 - ax, cz2 - az);
            const cnt = Math.round(area * 9);
            for (let c = 0; c < cnt; c++) {
              const u = rng();
              const v = rng();
              const x = lerp(lerp(ax, bx, v), lerp(cx2, dx, v), u);
              const yy = lerp(lerp(ay, by, v), lerp(cy2, dy, v), u);
              const z = lerp(lerp(az, bz, v), lerp(cz2, dz, v), u);
              if (yy > surf(x, z).y + 0.02) {
                stripGrass.push([x, yy - 0.04, z]);
                stripCov.add(ckey(x, z));
              }
            }
          }
          for (let k = 0; k < NC - 1; k++) {
            const a = base + k * 2;
            if ((dir > 0) !== (sd === 1)) {
              strip.i.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
            } else {
              strip.i.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
            }
          }
        }
        run = [];
      };
      for (let i = 0; i < N; i++) {
        // (a real road: a parapet and a retaining wall are runs of their own)
        if (!LOOP && t.barType[sd][i] === 2 && Math.abs(i - sIdx) >= 11) {
          if (REAL && run.length &&
              t.wallHold[sd][run[run.length - 1]] !== t.wallHold[sd][i]) {
            flush();
          }
          run.push(i);
        } else {
          flush();
        }
      }
      flush();
    }
    const fg = new THREE.BufferGeometry();
    fg.setAttribute('position', new THREE.Float32BufferAttribute(face.p, 3));
    fg.setAttribute('aSt', new THREE.Float32BufferAttribute(face.st, 2));
    fg.setIndex(face.i);
    fg.computeVertexNormals();
    sc.add(Object.assign(
        new THREE.Mesh(fg, stoneMat(this.renderer, K.wet)),
        {castShadow: true, receiveShadow: true, name: 'psWall'}));
    const cg = new THREE.BufferGeometry();
    cg.setAttribute('position', new THREE.Float32BufferAttribute(cap.p, 3));
    cg.setIndex(cap.i);
    cg.computeVertexNormals();
    sc.add(Object.assign(
        new THREE.Mesh(cg, capM),
        {castShadow: true, receiveShadow: true, name: 'psWallCap'}));
    // the wall face is a thin sheet with the hill behind it, and the hill
    // throws no shadow. Two unseen sheets inside the hill stand in for the
    // wall's body, so no sliver of sunlight slips in along the foot of the
    // wall
    {
      const bg = new THREE.BufferGeometry();
      bg.setAttribute('position', new THREE.Float32BufferAttribute(back.p, 3));
      bg.setIndex(back.i);
      sc.add(Object.assign(
          new THREE.Mesh(bg, new THREE.MeshBasicMaterial({
            colorWrite: false,
            depthWrite: false,
            side: THREE.DoubleSide,
          })),
          {castShadow: true, receiveShadow: false, name: 'psWallBody'}));
    }
    const sgm = new THREE.BufferGeometry();
    sgm.setAttribute('position', new THREE.Float32BufferAttribute(strip.p, 3));
    sgm.setAttribute('aRoad', new THREE.Float32BufferAttribute(strip.r, 1));
    sgm.setIndex(strip.i);
    sgm.computeVertexNormals();
    // (the real terrain shader reads aFor and aRock: no forest, no cut rock
    // on a wall top)
    if (REAL) {
      sgm.setAttribute(
          'aFor',
          new THREE.Float32BufferAttribute(
              new Float32Array(strip.r.length), 1));
      sgm.setAttribute(
          'aRock',
          new THREE.Float32BufferAttribute(
              new Float32Array(strip.r.length), 1));
    }
    // on a real road no slope term in the offset: the wall top and its end
    // banks lie a few centimetres under the hillside where it covers them,
    // and seen at a grazing angle the slope term reached past that (the wall
    // top drew through the hill beside a wall's end pier, a dashed dark
    // hairline along the bank's top). Where a real wall top runs out into the
    // hillside behind it the two lie a centimetre or more apart, which the
    // depth test tells apart on its own
    const stm = tm.clone();
    stm.onBeforeCompile = tm.onBeforeCompile;
    stm.customProgramCacheKey = tm.customProgramCacheKey;
    stm.polygonOffset = true;
    stm.polygonOffsetFactor = REAL ? 0 : -1;
    stm.polygonOffsetUnits = -2;
    stm.side = THREE.DoubleSide;
    sc.add(Object.assign(
        new THREE.Mesh(sgm, stm),
        {receiveShadow: true, castShadow: true, name: 'psWallTop'}));
  }

  // ---- W-beam guardrails on the open side, matt so they never glow. A real
  // road has them only where its baked edge says rail (type 0); elsewhere its
  // verge, bank, bales or rock stand there (below)
  {
    const profile = [
      [0.0, 0.52],
      [0.07, 0.56],
      [0.03, 0.645],
      [0.08, 0.71],
      [0.03, 0.775],
      [0.07, 0.86],
      [0.0, 0.9],
    ];
    const pos = [];
    const idx = [];
    const NPf = profile.length;
    // (a real road: the posts reach 2.5 m down; where a run of rail starts or
    // ends its shoulder eases into the ground falling away beside it, and a
    // post there still stands in the ground)
    const POST_FOOT = REAL ? -2.5 : -0.425;
    const postGB = new GeoBuilder();
    postGB.add(
        new THREE.BoxGeometry(0.1, 0.925 - POST_FOOT, 0.14),
        M(0.07, (0.925 + POST_FOOT) / 2, 0), 0x9a9da2);
    postGB.add(
        new THREE.BoxGeometry(0.15, 0.32, 0.12), M(-0.045, 0.71, 0), 0x86898e);
    const postGeo = postGB.build();
    const posts = [];
    for (const t of TRKS) {
      for (const sd of [0, 1]) {
        const N = t.n;
        const X = t !== TRKS[0];
        const sg = sd ? 1 : -1;
        let prev = false;
        for (let ii = 0; ii < (LOOP ? N + 1 : N); ii++) {
          const i = ii % N;
          let near = LOOP;
          if (REAL) {
            near = t.barType[sd][i] === 0;
          } else {
            for (let o = -3; o <= 3 && !near; o++) {
              const j = i + o;
              if (j >= 0 && j < N && t.barType[sd][j] !== 2) near = true;
            }
          }
          const on = near &&
              (LOOP || (i > 6 && i < N - 6 && Math.abs(i - sIdx) > 10)) &&
              !(X &&
                onT(t.px[i] + t.nx[i] * sg * t.bar[sd][i],
                    t.pz[i] + t.nz[i] * sg * t.bar[sd][i], 0.6));
          const inWall = !LOOP && t.barType[sd][i] === 2;
          if (on) {
            const base = pos.length / 3;
            // (by on a real road: the ground in front of a rail is a flat
            // shoulder at the road's height, Track._flatShoulder)
            const bx = t.px[i] + t.nx[i] * sg * t.bar[sd][i];
            const bz = t.pz[i] + t.nz[i] * sg * t.bar[sd][i];
            const by = LOOP ? surf(bx, bz).y + 0.12 :
                X           ? xY(i, bx, bz) :
                              t.py[i];
            for (const [dl, h] of profile) {
              const L = t.bar[sd][i] - (inWall ? 0.14 : 0.1) - dl;
              pos.push(
                  t.px[i] + t.nx[i] * sg * L, by + h,
                  t.pz[i] + t.nz[i] * sg * L);
            }
            if (prev) {
              for (let k = 0; k < NPf - 1; k++) {
                const a = base - NPf + k;
                const bb = base + k;
                if (sd) {
                  idx.push(a, a + 1, bb, a + 1, bb + 1, bb);
                } else {
                  idx.push(a, bb, a + 1, a + 1, bb, bb + 1);
                }
              }
            }
            // (a real road's short runs: a post at either end too)
            if ((i % 4 === 0 ||
                 (REAL &&
                  (!prev || i + 1 >= N || t.barType[sd][i + 1] !== 0))) &&
                !inWall && ii < N) {
              posts.push(
                  [bx, by, bz, -t.yaw[i] + Math.PI / 2 + (sd ? Math.PI : 0)]);
            }
          }
          prev = on;
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    sc.add(Object.assign(
        new THREE.Mesh(g, new THREE.MeshStandardMaterial({
          color: P.rail,
          roughness: 0.8,
          metalness: 0.1,
          side: THREE.DoubleSide,
        })),
        {castShadow: true, receiveShadow: true, name: 'psRail'}));
    const pm = new THREE.InstancedMesh(
        postGeo,
        new THREE.MeshStandardMaterial(
            {vertexColors: true, roughness: 0.6, metalness: 0.2}),
        posts.length);
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const one = new THREE.Vector3(1, 1, 1);
    const pv = new THREE.Vector3();
    posts.forEach(([x, y, z, ry], k) => {
      q.setFromAxisAngle(up, ry);
      m4.compose(pv.set(x, y, z), q, one);
      pm.setMatrixAt(k, m4);
    });
    // (userData.foot: the post's bottom below its base point)
    pm.castShadow = true;
    pm.receiveShadow = true;
    pm.frustumCulled = false;
    pm.name = 'psRailPost';
    pm.userData.foot = POST_FOOT;
    sc.add(pm);
  }

  // ---- Circuit: tyre stacks (four high, two side by side:
  // tyreStackGeometry) in front of the rails behind every gravel trap (the
  // outside of the corners), along the line the straw bales stood on, as a
  // closed row (a stack every 1.15 m). Painted face toward the road, every
  // second stack in the look's two colours in turn (TYRE_PAINT). The random
  // numbers the bales drew (their jitter, the top bale's, every bale's tint)
  // are still drawn, so nothing built after them moves; the stacks' own come
  // from trng.
  if (LOOP) {
    const BL = BALE_L;
    const SP = BALE_L + 0.03;
    const geo = tyreStackGeometry();
    const list = [];
    const trng = AX.RNG(20261126);
    const PT = TYRE_PAINT[LK ? LK.id : 'forest'].map(C);
    // nb: how many bales stood here (each drew one random number for its
    // tint); nk: the stacks so far, for their paint.
    let nb = 0;
    let nk = 0;
    const paint = () => {
      const k = nk++ % 4;
      const f = 0.9 + trng() * 0.1;
      return k === 0 ? PT[0].clone().multiplyScalar(f) :
          k === 2    ? PT[1].clone().multiplyScalar(f) :
                       RUBBER_PLAIN;
    };
    for (const t of TRKS) {
      for (const sd of [0, 1]) {
        const N = t.n;
        const X = t !== TRKS[0];
        const sg = sd ? 1 : -1;
        let acc = 0;
        let px0 = null;
        let pz0 = null;
        let tp = null;
        let need = 0;
        for (let i = 0; i < N; i++) {
          if (!(t.g0[sd][i] > 0)) {
            px0 = null;
            acc = 0;
            tp = null;
            continue;
          }
          const off = t.bar[sd][i] - 0.55;
          const x = t.px[i] + t.nx[i] * sg * off;
          const z = t.pz[i] + t.nz[i] * sg * off;
          if (X && onT(x, z, 0.8)) {
            px0 = null;
            acc = 0;
            tp = null;
            continue;
          }
          // The stacks: a closed, bolted row along the bales' line, one every
          // SP metres exactly (the bales stood a metre or so apart). Local +z
          // toward the road (turned round on the right side).
          const ry = -t.yaw[i] + (sd ? Math.PI : 0);
          if (!tp) {
            list.push(
                [x, surf(x, z).y, z, ry + (trng() - 0.5) * 0.03, 1, paint()]);
            need = SP;
          } else {
            const seg = Math.hypot(x - tp[0], z - tp[1]);
            const dr = ry - tp[2] -
                2 * Math.PI * Math.round((ry - tp[2]) / (2 * Math.PI));
            let u = need;
            for (; u <= seg; u += SP) {
              const f = u / seg;
              const fx = lerp(tp[0], x, f);
              const fz = lerp(tp[1], z, f);
              list.push([
                fx,
                surf(fx, fz).y,
                fz,
                tp[2] + dr * f + (trng() - 0.5) * 0.03,
                1,
                paint(),
              ]);
            }
            need = u - seg;
          }
          tp = [x, z, ry];
          // The bales' random numbers as they were drawn: one bale every 1.16 m
          // or more, its jitter, the one on top 92 % of the time.
          if (px0 !== null) acc += Math.hypot(x - px0, z - pz0);
          px0 = x;
          pz0 = z;
          if (acc < BL + 0.04 && nb && acc !== 0) continue;
          acc = 0;
          rng();
          nb++;
          if (rng() < 0.92) {
            rng();
            rng();
            rng();
            nb++;
          }
        }
      }
    }
    // Where the partner's road leaves the ridden one it is closed off: a wall
    // of tyre stacks right across it, a few metres out, painted face toward
    // the ridden road.
    if (XT) {
      const n = XT.n;
      const lim = WALL;
      const on = new Uint8Array(n);
      for (let i = 0; i < n; i++) {
        const j = t.nearest(XT.px[i], XT.pz[i], -1);
        on[i] = Math.abs(t.along(j, XT.px[i], XT.pz[i])) < 2.5 &&
                Math.abs(t.lateral(j, XT.px[i], XT.pz[i])) < lim ?
            1 :
            0;
      }
      const wall = (i, back) => {
        const nx = XT.nx[i];
        const nz = XT.nz[i];
        const ry = -Math.atan2(nz, nx) + (back ? Math.PI : 0);
        const half = hw + 0.9;
        const k = Math.ceil(half * 2 / BL);
        for (let q = 0; q < k; q++) {
          const o = -half + (q + 0.5) * (half * 2 / k);
          const x = XT.px[i] + nx * o;
          const z = XT.pz[i] + nz * o;
          const y = surf(x, z).y;
          // The rng() in the push is the bale's jitter; the three after it
          // are the bale on top and its jitter, as the bales drew them.
          list.push([x, y, z, ry + (rng() - 0.5) * 0.05, 1, paint()]);
          rng();
          rng();
          rng();
          nb += 2;
        }
      };
      for (let i = 0; i < n; i++) {
        const a = on[(i - 1 + n) % n];
        const b = on[i];
        // Leaving the ridden road (local +z points back along the partner's
        // road, to it), or coming back onto it.
        if (a && !b) {
          wall(i, false);
        } else if (!a && b) {
          wall((i - 1 + n) % n, true);
        }
      }
    }
    // The bales' tints.
    for (let k = 0; k < nb; k++) {
      rng();
    }
    // On Low, Ultra low and Trash the stacks throw no shadow: thousands of
    // small faceted tyres in the shadow pass for a darkening that the smaller
    // shadow maps there barely draw.
    this.tyres = instChunks0(
        geo, tyreMat(), list, 120, null, 'psTyre', (it) => it[5], QL > 0);
  }

  // ---- Circuit: ad boards of invented local firms (ADS, by look) hung on
  // the guardrail along the straights: on both sides of the main straight,
  // on the outside of the bend at the end of the next two longest. A
  // straight: 100 m or more where the curvature stays under 1/300 [1/m]
  // within 30 m either way. A board spans two posts (4 m apart), 3.7 x
  // 0.9 m, its face 0.26 m in front of the barrier line (in front of the
  // rail's beam), from 0.34 m to 1.24 m over the ground there; in banks of
  // five, 8 m apart. Never on the apron, a kerb or the gravel, nor over the
  // partner's road, by the start gantry or in the photographer's view. One
  // mesh, one texture (adAtlas): the brands in pairs along each bank, a bank
  // in the brand's colours, the next one swapped. Draws no random numbers,
  // so nothing after it moves.
  if (LOOP && !REAL) {
    const brands = ADS[LK ? LK.id : 'forest'];
    const at = adAtlas(
        brands, Math.min(16, this.renderer.capabilities.getMaxAnisotropy()));
    const wr = (i) => ((i % N) + N) % N;
    const H = Math.round(30 / t.ds);
    const ka = new Float32Array(N);
    const straight = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      ka[i] = Math.abs(t.k[i]);
    }
    for (let i = 0; i < N; i++) {
      let m = 0;
      for (let o = -H; o <= H; o++) {
        m = Math.max(m, ka[wr(i + o)]);
      }
      straight[i] = m < 1 / 300 ? 1 : 0;
    }
    const runs = [];
    let i0 = 0;
    while (i0 < N && straight[i0]) {
      i0++;
    }
    if (i0 < N) {
      for (let k = 0, i = i0; k < N; k++, i++) {
        if (straight[wr(i)] && !straight[wr(i - 1)]) {
          runs.push({a: i, b: i});
        } else if (straight[wr(i)] && runs.length) {
          runs[runs.length - 1].b = i;
        }
      }
    }
    const inRun = (r, i) => wr(i - r.a) <= r.b - r.a;
    const main = runs.find((r) => inRun(r, t.startIdx));
    const others = runs.filter((r) => r !== main && (r.b - r.a) * t.ds >= 100)
                       .sort((p, q) => q.b - q.a - (p.b - p.a))
                       .slice(0, 2);
    // The photographer (the ridden circuit's photo point, or its partner's;
    // js/photo.js spotFor): the tripod and its line of sight.
    const PS = t.def.photo ? t : XT && XT.def.photo ? XT : null;
    let sight = null;
    if (PS) {
      const P = PS.def.photo;
      const f = Math.round(P.fire / PS.ds) % PS.n;
      const st = Math.round(P.stand / PS.ds) % PS.n;
      const ps = P.side > 0 ? 1 : 0;
      const off = PS.bar[ps][st] + P.back;
      sight = [
        PS.px[st] + PS.nx[st] * (P.side > 0 ? 1 : -1) * off,
        PS.pz[st] + PS.nz[st] * (P.side > 0 ? 1 : -1) * off,
        PS.px[f],
        PS.pz[f],
      ];
    }
    const segD = (x, z, S) => {
      const dx = S[2] - S[0];
      const dz = S[3] - S[1];
      const u = clamp(
          ((x - S[0]) * dx + (z - S[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1);
      return Math.hypot(x - S[0] - dx * u, z - S[1] - dz * u);
    };
    const railAt = (sd, i, d) => {
      const sg = sd ? 1 : -1;
      const L = t.bar[sd][i] - d;
      return [t.px[i] + t.nx[i] * sg * L, t.pz[i] + t.nz[i] * sg * L];
    };
    // May a board's end stand at sample i on side sd?
    const fits = (sd, i) => {
      if (t.g0[sd][i] > 0) return false;
      const ap = t.apronW ? t.apronW[sd][i] : 0;
      if (t.bar[sd][i] - 0.26 < hw + Math.max(KW, t.kerbWd[sd][i]) + ap + 0.3) {
        return false;
      }
      const [x, z] = railAt(sd, i, 0.24);
      if (XT) {
        const j = XT.nearest(x, z, -1);
        if (Math.abs(XT.along(j, x, z)) < 2.5 &&
            Math.abs(XT.lateral(j, x, z)) < XT.hw + KW + 2) {
          return false;
        }
      }
      if (sight &&
          (segD(x, z, sight) < 4 ||
           Math.hypot(x - sight[0], z - sight[1]) < 8)) {
        return false;
      }
      const ds0 = Math.min(wr(i - t.startIdx), wr(t.startIdx - i)) * t.ds;
      if (ds0 < 14) return false;
      return true;
    };
    const pos = [];
    const nor = [];
    const uvs = [];
    const idx = [];
    const vA = new THREE.Vector3();
    const vB = new THREE.Vector3();
    const vN = new THREE.Vector3();
    const info = [];
    // One flat face: corners a b c d (each [x, y, z]) round its outline,
    // facing o; uv r = [u0, v0, u1, v1]: u0 at a/d, u1 at b/c, v0 at a/b.
    const face = (a, b, c, d, o, r) => {
      vA.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      vB.set(d[0] - a[0], d[1] - a[1], d[2] - a[2]);
      vN.crossVectors(vA, vB).normalize();
      const base = pos.length / 3;
      pos.push(...a, ...b, ...c, ...d);
      uvs.push(r[0], r[1], r[2], r[1], r[2], r[3], r[0], r[3]);
      const fl = vN.x * o[0] + vN.y * o[1] + vN.z * o[2] < 0;
      if (fl) vN.negate();
      for (let k = 0; k < 4; k++) {
        nor.push(vN.x, vN.y, vN.z);
      }
      if (fl) {
        idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
      } else {
        idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
    };
    const board = (sd, i, j, cell) => {
      const sg = sd ? 1 : -1;
      const ends = [i, j].map((q) => {
        const [rx, rz] = railAt(sd, q, 0);
        const y = surf(rx, rz).y + 0.12;
        return {
          f: railAt(sd, q, 0.26),
          b: railAt(sd, q, 0.22),
          y0: y + 0.22,
          y1: y + 1.12,
        };
      });
      const len =
          Math.hypot(ends[1].f[0] - ends[0].f[0], ends[1].f[1] - ends[0].f[1]);
      const cut = 0.15 / len;
      for (const e of ['f', 'b']) {
        const A = ends[0][e];
        const B = ends[1][e];
        const dx = B[0] - A[0];
        const dz = B[1] - A[1];
        ends[0][e] = [A[0] + dx * cut, A[1] + dz * cut];
        ends[1][e] = [B[0] - dx * cut, B[1] - dz * cut];
      }
      const m = Math.round((i + (j < i ? j + N : j)) / 2) % N;
      const toRoad = [-t.nx[m] * sg, 0, -t.nz[m] * sg];
      const P3 = (k, e, top) =>
          [ends[k][e][0], top ? ends[k].y1 : ends[k].y0, ends[k][e][1]];
      // The face, read from the road: on the left side (sd 0) from i to j, on
      // the right from j to i.
      const [L, R] = sd ? [1, 0] : [0, 1];
      const grey = at.uv(AD_BACK);
      face(
          P3(L, 'f', 0), P3(R, 'f', 0), P3(R, 'f', 1), P3(L, 'f', 1), toRoad,
          at.uv(cell));
      face(
          P3(R, 'b', 0), P3(L, 'b', 0), P3(L, 'b', 1), P3(R, 'b', 1),
          toRoad.map((v) => -v), grey);
      face(
          P3(L, 'f', 1), P3(R, 'f', 1), P3(R, 'b', 1), P3(L, 'b', 1), [0, 1, 0],
          grey);
      face(
          P3(L, 'f', 0), P3(R, 'f', 0), P3(R, 'b', 0), P3(L, 'b', 0),
          [0, -1, 0], grey);
      const tg = [t.tx[m], 0, t.tz[m]];
      for (const [k, s2] of [[0, -1], [1, 1]]) {
        face(
            P3(k, 'f', 0), P3(k, 'b', 0), P3(k, 'b', 1), P3(k, 'f', 1),
            tg.map((v) => v * s2), grey);
      }
    };
    let nB = 0;
    // Boards along run r on side sd, from post to post (every 4th sample, as
    // the posts stand).
    const line = (r, sd, tag) => {
      let a = r.a + 10;
      const b = r.b - 10;
      a += wr(4 - wr(a) % 4) % 4;
      let cb = 0;
      let bank = 0;
      let inBank = 0;
      let gap = 0;
      let first = null;
      let last = null;
      for (let i = a; i + 4 <= b; i += 4) {
        const q0 = wr(i);
        const q1 = wr(i + 4);
        let ok = true;
        for (let o = 0; o <= 4 && ok; o++) {
          ok = fits(sd, wr(i + o));
        }
        if (inBank === 5) {
          bank++;
          inBank = 0;
          gap = 2;
        }
        if (!ok || gap) {
          if (gap) {
            gap--;
          } else if (inBank) {
            bank++;
            inBank = 0;
          }
          continue;
        }
        const br = (Math.floor(cb / 2) + (sd ? 2 : 0)) % brands.length;
        board(sd, q0, q1, 2 * br + (bank % 2));
        cb++;
        inBank++;
        nB++;
        if (first === null) first = q0;
        last = q1;
      }
      if (cb) {
        info.push([
          tag,
          sd,
          +(first * t.ds).toFixed(0),
          +(last * t.ds).toFixed(0),
          cb,
        ]);
      }
    };
    if (main) {
      for (const sd of [0, 1]) {
        line(main, sd, 'main');
      }
    }
    others.forEach((r, k) => {
      let j = r.b;
      for (let o = 1; o < 300 && Math.abs(t.k[wr(j)]) < 1 / 200; o++) {
        j = r.b + o;
      }
      // A right-hander (k > 0) has its outside on the left.
      line(r, t.k[wr(j)] > 0 ? 0 : 1, 'straight' + (k + 1));
    });
    if (nB) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      g.setIndex(idx);
      g.computeBoundingSphere();
      sc.add(Object.assign(
          new THREE.Mesh(
              g,
              new THREE.MeshStandardMaterial({map: at.tex, roughness: 0.72})),
          {castShadow: true, receiveShadow: true, name: 'psAdBoard'}));
    } else {
      at.tex.dispose();
    }
    // runs: [which straight, side, from s [m], to s [m], boards], for the
    // report.
    this.adBoards = {n: nB, runs: info};
  }

  // ---- Start gantry with its lights, finish arch, both plain and dark.

  // gateWide: a real road's gantry posts on an open verge wider than 6 m,
  // listed with the dressing's.
  const gateWide = [];
  const gate = (i, isStart, label) => {
    const f = new THREE.Group();
    f.position.set(t.px[i], t.py[i], t.pz[i]);
    f.rotation.y = -t.yaw[i];
    f.name = isStart ? 'psGateStart' : 'psGateFinish';
    const gb = new GeoBuilder();
    const span = hw + 1.6;
    // A real road: each post reaches down to the ground beside the road,
    // wherever it falls away (rs: the group's +z on the track's side axis).
    // On an open verge up to 6 m wide the post stands just past its end,
    // never on the rideable verge (wider: as everywhere, listed).
    const rs =
        Math.sign(
            -Math.sin(t.yaw[i]) * t.nx[i] + Math.cos(t.yaw[i]) * t.nz[i]) ||
        1;
    const zs = [];
    const wp = [];
    for (const q of [-1, 1]) {
      const sd = q * rs > 0 ? 1 : 0;
      const open = REAL && t.barType[sd][i] === 6;
      const wide = open && t.bar[sd][i] - hw > 6;
      const d = open && !wide ? Math.max(span, t.bar[sd][i] + 0.3) : span;
      zs.push(q * d);
      if (wide) {
        gateWide.push([
          isStart ? 'gateStart' : 'gateFinish',
          i,
          sd,
          +t.bar[sd][i].toFixed(1),
        ]);
      }
      wp.push([t.px[i] + t.nx[i] * q * rs * d, t.pz[i] + t.nz[i] * q * rs * d]);
    }
    for (const z of zs) {
      const lo = REAL ? Math.min(0, t.groundAt(i, z * rs) - t.py[i]) - 0.3 : 0;
      gb.add(
          roundedBox(0.4, 5.6 - lo, 0.4, 0.06, 2), M(0, (5.6 + lo) / 2, z),
          0x34363b);
    }
    f.userData.posts = wp;
    gb.add(
        roundedBox(0.5, 1.1, zs[1] - zs[0] + 0.4, 0.08, 2),
        M(0, 5.4, (zs[0] + zs[1]) / 2), 0x2c2e33);
    const m = new THREE.Mesh(
        gb.build(),
        new THREE.MeshStandardMaterial({vertexColors: true, roughness: 0.75}));
    m.castShadow = true;
    f.add(m);
    const banner = new THREE.Mesh(
        new THREE.PlaneGeometry(span * 2 - 0.6, 0.9),
        new THREE.MeshStandardMaterial({
          map: W.textTex(
              label || (isStart ? 'START' : 'ZIEL · FINISH'),
              isStart ? '#b8322c' : '#26282c', '#f4efe6', 1024, 128),
          roughness: 0.8,
          side: THREE.DoubleSide,
        }));
    banner.position.set(-0.27, 5.4, 0);
    banner.rotation.y = -Math.PI / 2;
    f.add(banner);
    if (isStart) {
      for (let k = 0; k < 5; k++) {
        const l = new THREE.Mesh(
            new THREE.SphereGeometry(0.22, 12, 8),
            new THREE.MeshBasicMaterial({color: 0x220806}));
        l.position.set(-0.3, 4.55, (k - 2) * 0.8);
        f.add(l);
        this.startLights.push(l);
      }
    }
    sc.add(f);
  };
  if (LOOP) {
    gate(t.startIdx, true, 'START · ZIEL');
  } else {
    gate(t.startIdx, true);
    gate(t.finishIdx, false);
  }
  // The photographer's tripod (js/photo.js), on every world: one with no
  // photo point clears the last one's.
  if (AX.Photo) AX.Photo.place(this, t, surf);
  // 1 m cells where a real road's trees must not stand: round the houses and
  // marshal posts, the photographer's line of sight.
  const noTree = new Set();
  // A real road's roadside and race dressing (below): barriers by their
  // baked type, road furniture, parking bays and houses.
  if (REAL) {
    this.dressInfo = realDressing({
      sc,
      t,
      surf,
      RW,
      hw,
      KW,
      tm,
      wet: K.wet,
      inst: instChunks0,
      cover: (x, z) => stripCov.add(ckey(x, z)),
      noTree,
      ckey,
    });
    this.dressInfo.wide.push(...gateWide);
  }

  // ---- The stone bridge over the stream, and the water.
  if (t.stream) {
    const S = t.stream;
    const i = S.idx;
    const Tv = new THREE.Vector3(Math.cos(t.yaw[i]), 0, Math.sin(t.yaw[i]));
    const Nn = new THREE.Vector3(t.nx[i], 0, t.nz[i]);
    const UP = new THREE.Vector3(0, 1, 0);
    const O = new THREE.Vector3(t.px[i], t.py[i], t.pz[i]);
    const sm = stoneMat(this.renderer, K.wet);
    const capM = new THREE.MeshStandardMaterial({
      color: K.wet ? wetJS(P.cap, WET.stone) : P.cap,
      roughness: 0.95,
    });
    const Rr = 3.3;
    const base = -5.6;
    const spring = -4.3;
    const withSt = (g, sx, sy) => {
      const p = g.attributes.position;
      const st = new Float32Array(p.count * 2);
      for (let k = 0; k < p.count; k++) {
        st[k * 2] = p.getX(k) * sx;
        st[k * 2 + 1] = p.getY(k) * sy + 6;
      }
      g.setAttribute('aSt', new THREE.BufferAttribute(st, 2));
      return g;
    };
    for (const sd of [0, 1]) {
      const sg = sd ? 1 : -1;
      const lat = t.bar[sd][i] + 0.2;
      const sh = new THREE.Shape();
      sh.moveTo(-12, base);
      sh.lineTo(12, base);
      sh.lineTo(12, 0.02);
      sh.lineTo(-12, 0.02);
      sh.lineTo(-12, base);
      const hole = new THREE.Path();
      hole.moveTo(-Rr, base + 0.3);
      hole.lineTo(-Rr, spring);
      hole.absarc(0, spring, Rr, Math.PI, 0, true);
      hole.lineTo(Rr, base + 0.3);
      hole.lineTo(-Rr, base + 0.3);
      sh.holes.push(hole);
      const g = withSt(
          new THREE.ExtrudeGeometry(
              sh, {depth: 0.55, bevelEnabled: false, curveSegments: 20}),
          1, 1);
      const Z = Nn.clone().multiplyScalar(sg);
      const Mx = new THREE.Matrix4().makeBasis(Tv, UP, Z).setPosition(
          O.clone().addScaledVector(Z, lat));
      g.applyMatrix4(Mx);
      g.computeVertexNormals();
      sc.add(Object.assign(
          new THREE.Mesh(g, sm), {castShadow: true, receiveShadow: true}));
      // On one side the placement mirrors the box: turn its triangles back
      // round, or parapet and cap show their insides and are lit from the
      // wrong side.
      const unMirror = (bg) => {
        if (Mx.determinant() < 0) {
          const ix = bg.index;
          for (let k = 0; k < ix.count; k += 3) {
            const a = ix.getX(k + 1);
            ix.setX(k + 1, ix.getX(k + 2));
            ix.setX(k + 2, a);
          }
        }
        return bg;
      };
      const pg = withSt(new THREE.BoxGeometry(24, 1.0, 0.45), 1, 1);
      pg.translate(0, 0.5, 0.22);
      pg.applyMatrix4(Mx);
      unMirror(pg);
      sc.add(Object.assign(
          new THREE.Mesh(pg, sm), {castShadow: true, receiveShadow: true}));
      const cg = new THREE.BoxGeometry(24.2, 0.12, 0.6);
      cg.translate(0, 1.06, 0.22);
      cg.applyMatrix4(Mx);
      unMirror(cg);
      sc.add(Object.assign(new THREE.Mesh(cg, capM), {castShadow: true}));
    }
    {
      const L0 = -(t.bar[0][i] + 0.2);
      const L1 = t.bar[1][i] + 0.2;
      const Pp = [];
      const idx = [];
      const seg = 20;
      for (let k = 0; k <= seg; k++) {
        const a = Math.PI * k / seg;
        const u = Math.cos(a) * Rr;
        const v = spring + Math.sin(a) * Rr;
        for (const L of [L0, L1]) {
          const p = O.clone()
                        .addScaledVector(Tv, u)
                        .addScaledVector(UP, v)
                        .addScaledVector(Nn, L);
          Pp.push(p.x, p.y, p.z);
        }
        if (k) {
          const a0 = (k - 1) * 2;
          const a1 = k * 2;
          idx.push(a0, a0 + 1, a1, a1, a0 + 1, a1 + 1);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(Pp, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      sc.add(Object.assign(
          new THREE.Mesh(
              g,
              new THREE.MeshStandardMaterial(
                  {color: C('#6f675e'), roughness: 1, side: THREE.DoubleSide})),
          {receiveShadow: true}));
    }
    this.streamPts = S;
  }

  // ---- Vegetation and rocks, all standing on surf().
  const m4 = new THREE.Matrix4();
  const qq = new THREE.Quaternion();
  const sv = new THREE.Vector3();
  const pv = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const tint = new THREE.Color();
  const eu = new THREE.Euler();
  const instChunks =
      (geo, mat, list, cell, cast, hMax, tintOn, receive, far, name) => {
        const groups = new Map();
        for (const it of list) {
          const k = Math.floor(it[0] / cell) + ',' + Math.floor(it[2] / cell);
          (groups.get(k) || groups.set(k, []).get(k)).push(it);
        }
        let n = 0;
        for (const [, L] of groups) {
          let x0 = 1e9;
          let x1 = -1e9;
          let y0 = 1e9;
          let y1 = -1e9;
          let z0 = 1e9;
          let z1 = -1e9;
          for (const [x, y, z] of L) {
            x0 = Math.min(x0, x);
            x1 = Math.max(x1, x);
            y0 = Math.min(y0, y);
            y1 = Math.max(y1, y);
            z0 = Math.min(z0, z);
            z1 = Math.max(z1, z);
          }
          const r =
              Math.hypot(x1 - x0, y1 - y0 + hMax, z1 - z0) / 2 + hMax * 0.6;
          const im = new THREE.InstancedMesh(
              shareGeo(
                  geo, (x0 + x1) / 2, (y0 + y1) / 2 + hMax * 0.4, (z0 + z1) / 2,
                  r),
              mat, L.length);
          L.forEach(([x, y, z, ry, s], k) => {
            qq.setFromAxisAngle(up, ry);
            sv.set(s, s, s);
            pv.set(x, y, z);
            m4.compose(pv, qq, sv);
            im.setMatrixAt(k, m4);
            if (tintOn) {
              im.setColorAt(k, tint.setHSL(0, 0, 0.86 + rng() * 0.26));
            }
          });
          im.instanceMatrix.needsUpdate = true;
          if (im.instanceColor) im.instanceColor.needsUpdate = true;
          im.castShadow = cast;
          im.receiveShadow = receive !== false;
          im.frustumCulled = true;
          if (name) im.name = name;
          sc.add(im);
          n += L.length;
          // The same trees in a simpler shape, for when the whole cell is far
          // away (update() switches): same places, same tints.
          if (far) {
            const fm = new THREE.InstancedMesh(
                shareGeo(
                    far.geo, (x0 + x1) / 2, (y0 + y1) / 2 + hMax * 0.4,
                    (z0 + z1) / 2, r),
                mat, L.length);
            fm.instanceMatrix = im.instanceMatrix;
            fm.instanceColor = im.instanceColor;
            fm.castShadow = false;
            fm.receiveShadow = im.receiveShadow;
            fm.frustumCulled = true;
            fm.visible = false;
            sc.add(fm);
            (this.treeLod || (this.treeLod = [])).push({
              x: (x0 + x1) / 2,
              z: (z0 + z1) / 2,
              hd: Math.hypot(x1 - x0, z1 - z0) / 2,
              near: im,
              far: fm,
              d: far.d,
            });
          }
        }
        return n;
      };
  // Where something may stand: clear of the road and the barriers by its
  // radius; never on the wall-top ground (that is its own mesh).
  const wallCov = new Set();
  const clearAt = (x, z, rad) => {
    if (REAL && !RW.inCorridor(x, z)) return null;
    if (fenceAt.has(Math.floor(x / 3) + ',' + Math.floor(z / 3))) return null;
    const g = surf(x, z);
    if (g.e < rad + 0.6 || (SEA && g.y < SEA.level + 1.5)) return null;
    if (covered(x, z) || covered(x + rad, z) || covered(x - rad, z) ||
        covered(x, z + rad) || covered(x, z - rad)) {
      return null;
    }
    if (wallCov.size) {
      for (let a = 0; a < 9; a++) {
        const r = a ? rad : 0;
        if (wallCov.has(ckey(
                x + r * Math.cos(a * 0.785), z + r * Math.sin(a * 0.785)))) {
          return null;
        }
      }
    }
    if (Math.abs(x - t.px[t.startIdx]) < 9 &&
        Math.abs(z - t.pz[t.startIdx]) < 9) {
      return null;
    }
    if (Math.abs(x - t.px[t.finishIdx]) < 9 &&
        Math.abs(z - t.pz[t.finishIdx]) < 9) {
      return null;
    }
    return g;
  };
  const nearStream = (x, z) =>
      t.stream && t.streamDist(x, z) < t.stream.W + 2.5;
  // Wooden fences along a few open meadows: round, slightly leaning posts,
  // two rails per span, weathered wood.
  const fenceAt = new Set();
  const fkey = (x, z) => Math.floor(x / 3) + ',' + Math.floor(z / 3);
  // A look's dry stone walls, before all else that stands in the meadows: the
  // landmarks, fences, trees and rocks keep clear of them (wallCov); the grass
  // grows right up to them.
  if (LK && LK.walls) {
    const runs =
        LK.walls(t, [gx0, gx1, gz0, gz1], (x, z, r) => clearAt(x, z, r));
    this.dryWalls = runs;
    dryStone({
      runs,
      surf,
      wet: K.wet,
      lite: UL,
      renderer: this.renderer,
      add: (near, far, x, z, hd) => {
        sc.add(near);
        if (!far) return;
        sc.add(far);
        (this.treeLod || (this.treeLod = []))
            .push({x, z, hd, near, far, d: TR ? 40 : 75});
      },
    });
    for (const R of runs) {
      for (const [x, z] of R) {
        for (let a = -1; a <= 1; a++) {
          for (let b = -1; b <= 1; b++) {
            wallCov.add(ckey(x + a * 0.8, z + b * 0.8));
          }
        }
      }
    }
  }
  {
    const pos = [];
    const col = [];
    const wood = [C('#6c5541'), C('#7a604a'), C('#5e4a39'), C('#846a52')];
    const tmpC = new THREE.Color();
    const addCyl = (a, b, r0, r1, c) => {
      const g = new THREE.CylinderGeometry(r1, r0, 1, 6, 1, false);
      const d = new THREE.Vector3().subVectors(b, a);
      const L = d.length();
      const q = new THREE.Quaternion().setFromUnitVectors(
          new THREE.Vector3(0, 1, 0), d.clone().normalize());
      g.applyMatrix4(new THREE.Matrix4().compose(
          a.clone().add(b).multiplyScalar(0.5), q, new THREE.Vector3(1, L, 1)));
      const ng = g.toNonIndexed();
      const pp = ng.attributes.position.array;
      for (let k = 0; k < pp.length; k += 3) {
        pos.push(pp[k], pp[k + 1], pp[k + 2]);
        const sh = 0.92 + 0.12 * Math.sin(pp[k] * 3.1 + pp[k + 2] * 2.3);
        col.push(c.r * sh, c.g * sh, c.b * sh);
      }
      g.dispose();
      ng.dispose();
    };
    let runs = 0;
    for (let tries = 0; tries < 400 && runs < 9; tries++) {
      const i0 = 120 + Math.floor(rng() * (N - 360));
      const sd = rng() < 0.5 ? 0 : 1;
      const sg = sd ? 1 : -1;
      const off = t.bar[sd][i0] + 7 + rng() * 6;
      const pts = [];
      for (let i = i0; i < Math.min(N - 100, i0 + 140); i += 3) {
        const x = t.px[i] + t.nx[i] * sg * off;
        const z = t.pz[i] + t.nz[i] * sg * off;
        const g = surf(x, z);
        const gy = g.y;
        if (g.e < 5 || covered(x, z) || nearStream(x, z) ||
            wallCov.has(ckey(x, z)) || forestJS(x, z) > 0.3 ||
            (SEA && gy < SEA.level + 1.5)) {
          break;
        }
        const sl = Math.hypot(surf(x + 1, z).y - gy, surf(x, z + 1).y - gy);
        if (sl > 0.45) break;
        if (pts.length &&
            Math.hypot(x - pts[pts.length - 1][0], z - pts[pts.length - 1][2]) <
                1.8) {
          continue;
        }
        pts.push([x, gy, z]);
      }
      if (pts.length < 10) continue;
      if (pts.some(([x, , z]) => fenceAt.has(fkey(x, z)))) continue;
      runs++;
      (this.fenceSpots || (this.fenceSpots = [])).push([
        i0,
        sd,
        pts.length,
        +off.toFixed(2),
      ]);
      const top = [];
      pts.forEach(([x, y, z], k) => {
        const c = tmpC.copy(wood[Math.floor(rng() * wood.length)]).clone();
        const h = 1.12 + rng() * 0.16;
        const lx = (rng() - 0.5) * 0.08;
        const lz = (rng() - 0.5) * 0.08;
        const a = new THREE.Vector3(x, y - 0.35, z);
        const b = new THREE.Vector3(x + lx, y + h, z + lz);
        addCyl(a, b, 0.07, 0.055, c);
        top.push(b);
        (this.fencePosts || (this.fencePosts = [])).push([x, y, z]);
        for (let dx = -1; dx <= 1; dx++) {
          for (let dz = -1; dz <= 1; dz++) {
            fenceAt.add(fkey(x + dx * 2.5, z + dz * 2.5));
          }
        }
        if (k) {
          for (const hh of [0.5, 0.92]) {
            const p0 = top[k - 1];
            const p1 = b;
            const y0 = pts[k - 1][1];
            const y1 = y;
            const A =
                new THREE.Vector3(p0.x, y0 + hh + (rng() - 0.5) * 0.05, p0.z);
            const B =
                new THREE.Vector3(p1.x, y1 + hh + (rng() - 0.5) * 0.05, p1.z);
            const dir = new THREE.Vector3().subVectors(B, A).normalize();
            A.addScaledVector(dir, -0.12);
            B.addScaledVector(dir, 0.12);
            addCyl(
                A, B, 0.04, 0.04,
                tmpC.copy(wood[Math.floor(rng() * wood.length)])
                    .multiplyScalar(0.95)
                    .clone());
          }
        }
      });
    }
    if (pos.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.computeVertexNormals();
      sc.add(Object.assign(
          new THREE.Mesh(
              g,
              new THREE.MeshStandardMaterial(
                  {vertexColors: true, roughness: 0.95})),
          {castShadow: true, receiveShadow: true, name: 'psFence'}));
    }
    this.fenceRuns = runs;
  }
  // A look's landmarks, before the trees: the trees keep clear of them
  // (stripCov, as under a wall's top).
  const MK = LK && LK.props ? LK.props({
    t,
    sc,
    surf,
    clearAt,
    natAt,
    dRoad,
    K,
    PQ,
    inFine: (x, z) => x > gx0 && x < gx1 && z > gz0 && z < gz1,
    // What turns in the wind (updateStyled: the windmill's sails).
    turn: (o) => {
      this.sails = o;
    },
    cover: (x, z, r) => {
      for (let a = -r; a <= r; a++) {
        for (let b = -r; b <= r; b++) {
          if (a * a + b * b <= r * r) stripCov.add(ckey(x + a, z + b));
        }
      }
    },
  }) :
                              null;
  // Trees: forest by noise, meadows open along much of the road, a few
  // golden larches and maples nearer the road. A look puts its own kinds in
  // their place: the coast's cypresses of 9-13 m for the pines, its olives
  // of about 4.5-5.5 m for the leaf trees; the canyon's three dead trees of
  // 4.6-7.4 m for the pines, no leaf trees.
  const KD = LK ? LK.kinds(rng, UL) : null;
  const pineG = KD ? KD.pines : [
    0,
    1,
    2,
    3,
    4,
  ].map((k) => pineGeometry(rng, 12 + k * 1.9, 2.6 + (k % 3) * 0.3, 7, 9));
  const leafG = KD ? KD.leafs : [
    0,
    1,
    2,
    3,
  ].map((k) => leafTreeGeometry(rng, 7.5 + k * 1.3, k % 2 ? P.maple : P.gold));
  const pines = pineG.map(() => []);
  const leafs = leafG.map(() => []);
  // Ultra low drops just over half of the trees beyond 40 m from the road
  // (fewer from 18 m on), none closer: the road keeps its trees, the forest
  // stays a forest. The choice has random numbers of its own (thin).
  const thin = AX.RNG(6161);
  // A look: what grows is its trees() on the same 5.2 m grid, and a cypress
  // line along the road here and there, 5 m behind the barrier on the land
  // side; the landmarks' trees join their lists. None in a landmark's line
  // of sight (MK.views).
  const inView = (x, z) => MK && MK.views.some(([ax, az, bx, bz, w]) => {
    const ux = bx - ax;
    const uz = bz - az;
    const f =
        clamp(((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz), 0, 1);
    return Math.hypot(ax + ux * f - x, az + uz * f - z) < w;
  });
  if (LK) {
    for (let x = gx0 + 6; x < gx1 - 6; x += 5.2) {
      for (let z = gz0 + 6; z < gz1 - 6; z += 5.2) {
        const px = x + (rng() - 0.5) * 4.4;
        const pz = z + (rng() - 0.5) * 4.4;
        const g = clearAt(px, pz, 2.4);
        if (!g) continue;
        const e = g.e;
        const y = g.y;
        const gx = surf(px + 1.5, pz).y - y;
        const gz = surf(px, pz + 1.5).y - y;
        if (Math.hypot(gx, gz) / 1.5 > 0.9) continue;
        const kd = LK.trees(rng, px, pz, e, SEA ? TN.seaQ(px, pz) : -1e9);
        if (kd == null || inView(px, pz)) continue;
        const tree = kd ? [px, y - 0.15, pz, rng() * 6.283, 0.9 + rng() * 0.2] :
                          [px, y - 0.2, pz, rng() * 6.283, 0.9 + rng() * 0.18];
        // A bush reaches down to the ground all round: it sits on the lowest
        // of it.
        if (LK.leafy && !kd) {
          if (Math.hypot(gx, gz) / 1.5 > 0.4) continue;
          for (let a = 0; a < 8; a++) {
            tree[1] = Math.min(
                tree[1],
                surf(px + Math.cos(a * 0.785) * 2, pz + Math.sin(a * 0.785) * 2)
                    .y);
          }
        }
        if (!UL ||
            (TR ? e < 10 || thin() > 0.75 * smoothstep(10, 30, e) :
                  e < 18 || thin() > 0.55 * smoothstep(18, 40, e))) {
          (kd ? leafs : pines)[Math.floor(rng() * (kd ? leafs : pines).length)]
              .push(tree);
        }
      }
    }
    if (LK.lines) {
      for (const sd of [0, 1]) {
        for (let i = 30; i < N - 30; i += 8) {
          // The lines come in stretches of a few hundred metres.
          const sg = sd ? 1 : -1;
          if (nA(i * t.ds * 0.0045 + 1.3, 0.7 + sd * 3.1) < 0.4) continue;
          // Never between the road and the sea.
          if (SEA && (t.nx[i] * SEA.dx + t.nz[i] * SEA.dz) * sg > -0.3) {
            continue;
          }
          const d = t.bar[sd][i] + 5 + (rng() - 0.5);
          const x = t.px[i] + t.nx[i] * sg * d;
          const z = t.pz[i] + t.nz[i] * sg * d;
          const g = clearAt(x, z, 1.8);
          if (!g || inView(x, z)) continue;
          const y = g.y;
          const gx = surf(x + 1.5, z).y - y;
          const gz = surf(x, z + 1.5).y - y;
          if (Math.hypot(gx, gz) / 1.5 > 0.9) continue;
          pines[1 + (i >> 3) % 2].push(
              [x, y - 0.2, z, rng() * 6.283, 0.95 + rng() * 0.1]);
        }
      }
    }
    if (MK) {
      for (const [k, x, y, z, ry, sc2] of MK.trees) {
        pines[k].push([x, y, z, ry, sc2]);
      }
    }
  }
  // A real road plants by its land cover instead (below).
  if (!REAL && !LK) {
    for (let x = gx0 + 6; x < gx1 - 6; x += 5.2) {
      for (let z = gz0 + 6; z < gz1 - 6; z += 5.2) {
        const px = x + (rng() - 0.5) * 4.4;
        const pz = z + (rng() - 0.5) * 4.4;
        const f = forestJS(px, pz);
        const s = 0.78 + rng() * 0.5;
        const g = clearAt(px, pz, 2.4 * s + 1.2);
        if (!g || nearStream(px, pz)) continue;
        const e = g.e;
        const y = g.y;
        const lone = rng() < 0.05 && e < 45;
        // Denser further from the road, so the view closes in; open meadow
        // right along it in places.
        const thr = 0.3 - 0.25 * smoothstep(30, 120, e) +
            0.18 * (1 - smoothstep(6, 22, e));
        if (f < thr && !lone) continue;
        const gx = surf(px + 1.5, pz).y - y;
        const gz = surf(px, pz + 1.5).y - y;
        if (Math.hypot(gx, gz) / 1.5 > 1.3) continue;
        const leaf = lone || rng() < (e < 30 ? 0.25 : e < 70 ? 0.1 : 0.03);
        const into = leaf && e < 110 ? leafs[Math.floor(rng() * leafs.length)] :
                                       pines[Math.floor(rng() * pines.length)];
        const tree = leaf && e < 110 ?
            [px, y - 0.15, pz, rng() * 6.283, s * 0.95] :
            [px, y - 0.2, pz, rng() * 6.283, s];
        // Trash: three in four gone beyond 30 m.
        if (!UL ||
            (TR ? e < 10 || thin() > 0.75 * smoothstep(10, 30, e) :
                  e < 18 || thin() > 0.55 * smoothstep(18, 40, e))) {
          into.push(tree);
        }
      }
    }
  }
  // A real road: what grows is what the land cover says, in the region's mix
  // (js/flora.js). Where forest meets the road the trees stand right at the
  // verge's end (the crash line), a row of trunks along it; the forest fills
  // in behind. Reed lines the lake shores. All with random numbers of their
  // own (fr), so nothing on the other tracks moves.
  const FLORA = REAL ? {
    kinds: {},
    n: {},
    fr: AX.RNG(20261124),
    region: t.def.region || 'voralpen',
  } :
                       null;
  const FORESTC = (c) => c >= 1 && c <= 3;
  if (REAL) {
    const F = AX.Flora;
    const fr = FLORA.fr;
    const region = FLORA.region;
    const SIZES =
        {fir: [14, 17], beech: [10.5, 13], sycamore: [9.5, 11.5], reed: [1.9]};
    for (const k of F.KINDS) {
      FLORA.kinds[k] =
          SIZES[k].map((h) => ({g: F.geometry(k, fr, h), list: []}));
    }
    const put = (kind, x, y, z, s, e) => {
      if (UL &&
          !(TR ? e < 10 || thin() > 0.75 * smoothstep(10, 30, e) :
                 e < 18 || thin() > 0.55 * smoothstep(18, 40, e))) {
        return;
      }
      const ry = fr() * 6.283;
      if (kind === 'spruce') {
        pines[Math.floor(fr() * pines.length)].push([x, y - 0.2, z, ry, s]);
      } else if (kind === 'leaf') {
        leafs[Math.floor(fr() * leafs.length)].push(
            [x, y - 0.15, z, ry, s * 0.95]);
      } else {
        const V = FLORA.kinds[kind];
        V[Math.floor(fr() * V.length)].list.push(
            [x, y - (kind === 'reed' ? 0.1 : 0.2), z, ry, s]);
      }
      FLORA.n[kind] = (FLORA.n[kind] || 0) + 1;
    };
    // Where a plant may stand: on the corridor, at least eMin past the
    // barrier line (the verge's end), clear of the gates, not on water or
    // paved ground.
    const sx = t.px[t.startIdx];
    const sz = t.pz[t.startIdx];
    const fx = t.px[t.finishIdx];
    const fz = t.pz[t.finishIdx];
    // A trunk's radius at its foot [m], the largest tree's, with room.
    const TRUNK = 0.45;
    // No tree on the ground carried over a retaining wall's top: within 1.5 m
    // along the road of a sample of a drawn retaining-wall run (3 samples or
    // more, as the walls above), from its barrier line to 6.5 m behind it
    // (the wall-top strip reaches 6 m; a trunk just past its end stood on its
    // last metre). Reed is left alone (the check is for trees).
    // Also past each end, over the pier and the end bank (A = END_A x the
    // wall's height + 0.3 m along the road) and 3 m more, measured from the
    // end itself whichever leg of the road is nearer. Without it a trunk
    // stood right behind a wall's end pier, two samples past the run
    // (Oberjoch s 3042), another on the hillside between the legs of a
    // hairpin past one (s 551). It looks at no leg: on a hairpin it keeps
    // trees off that patch of the other leg's side too (only ever fewer
    // trees).
    const holdEnds = [];
    const holdRun = [0, 1].map((s) => {
      const a = new Uint8Array(N);
      for (let i = 0; i < N;) {
        if (t.barType[s][i] !== 2 || !t.wallHold[s][i]) {
          i++;
          continue;
        }
        let j = i;
        while (j + 1 < N && t.barType[s][j + 1] === 2 && t.wallHold[s][j + 1]) {
          j++;
        }
        if (j - i >= 2) {
          a.fill(1, i, j + 1);
          holdEnds.push([s, i, -1], [s, j, 1]);
        }
        i = j + 1;
      }
      return a;
    });
    const pastEnd = (x, z) => holdEnds.some(([s, e, dir]) => {
      const a = t.along(e, x, z) * dir;
      const l = t.lateral(e, x, z) * (s ? 1 : -1);
      return a > 0 && a < END_A * t.wallH[s][e] + 3.3 &&
          l > t.bar[s][e] - 0.3 && l < t.bar[s][e] + 6.5;
    });
    const onWallTop = (x, z) => {
      const j = t.nearest(x, z, -1);
      const l = t.lateral(j, x, z);
      const s = l < 0 ? 0 : 1;
      return (!!holdRun[s][j] && Math.abs(t.along(j, x, z)) < 1.5 &&
              Math.abs(l) > t.bar[s][j] - 0.3 &&
              Math.abs(l) < t.bar[s][j] + 6.5) ||
          pastEnd(x, z);
    };
    const spot = (x, z, eMin, tree = true) => {
      if (!RW.inCorridor(x, z) || fenceAt.has(fkey(x, z)) || covered(x, z) ||
          noTree.has(ckey(x, z))) {
        return null;
      }
      if (tree && onWallTop(x, z)) return null;
      const c = RW.cover(x, z);
      if (c === 11 || c === 13) return null;
      if ((Math.abs(x - sx) < 9 && Math.abs(z - sz) < 9) ||
          (Math.abs(x - fx) < 9 && Math.abs(z - fz) < 9)) {
        return null;
      }
      const g = surf(x, z);
      const e = g.e;
      const y = g.y;
      if (e < eMin) return null;
      // Near the road, the exact distance past the barrier line (surf's is
      // interpolated over the 2 m grid, which blurs the step where a narrow
      // verge widens).
      if (e < 15) {
        const j = t.nearest(x, z, -1);
        const l = t.lateral(j, x, z);
        if (Math.abs(t.along(j, x, z)) <= 2.5 &&
            Math.abs(l) - t.bar[l < 0 ? 0 : 1][j] < eMin) {
          return null;
        }
      }
      // The Kesselberg's forest stands on slopes up to 60 degrees.
      if (Math.hypot(surf(x + 1.5, z).y - y, surf(x, z + 1.5).y - y) / 1.5 >
          1.8) {
        return null;
      }
      // On a slope the trunk stands on the lowest ground round its foot, so
      // its downhill side does not float.
      let low = y;
      for (let a = 0; a < 6; a++) {
        low = Math.min(
            low,
            surf(
                x + Math.cos(a * 1.047) * TRUNK,
                z + Math.sin(a * 1.047) * TRUNK)
                .y);
      }
      return {e, y: low};
    };
    const size = () => 0.78 + fr() * 0.5;
    // The tree line: every 4-7 m along each side where the ground behind the
    // verge's end is forest, a trunk 0.5-1.5 m past it (the crowns reach over
    // the verge, as they do). A spruce's or fir's lowest tiers never hang
    // over the asphalt (they would fill the camera): behind a rail or a
    // narrow verge such a trunk stands a crown's radius off the road's edge.
    // A beech or sycamore stays at the verge's end and may arch over the
    // road, as on the real one, as long as nothing of its crown over the road
    // hangs lower than 3 m above it (else it steps back like the conifers).
    const CROWN = 2.4;
    const BL_LOW = 0.3;
    const BL_REACH = 0.45;
    const archOk = (kind, i, o, y, s) => {
      // Fine when its crown does not reach the asphalt at all.
      const H = SIZES[kind];
      if (o - BL_REACH * H[H.length - 1] * s >= hw) return true;
      return y - 0.2 + BL_LOW * H[0] * s - t.py[i] >= 3;
    };
    for (let sd = 0; sd < 2; sd++) {
      const sg = sd ? 1 : -1;
      for (let i = 2; i < N - 2;
           i += Math.max(1, Math.round((4.2 + fr() * 3) / t.ds))) {
        const bar = t.bar[sd][i];
        const ox = t.nx[i] * sg;
        const oz = t.nz[i] * sg;
        const c =
            RW.cover(t.px[i] + ox * (bar + 2.5), t.pz[i] + oz * (bar + 2.5));
        if (!FORESTC(c)) continue;
        const kind = F.pick(region, c, fr);
        const s = size();
        const base = bar + 0.45 + fr() * 1.05;
        const clamp = Math.max(base, hw + 0.5 + CROWN * s);
        const al = (fr() - 0.5) * 1.6;
        const cy = Math.cos(t.yaw[i]);
        const syw = Math.sin(t.yaw[i]);
        const broad = kind === 'beech' || kind === 'sycamore';
        // The 4 m cover raster can call the trunk's spot paved, from the
        // road's own strip: then a metre further out.
        for (const o of broad ? [base, base + 1.2, clamp, clamp + 1.2] :
                                [clamp, clamp + 1.2]) {
          const x = t.px[i] + ox * o + cy * al;
          const z = t.pz[i] + oz * o + syw * al;
          const g = spot(x, z, 0.35);
          if (g && broad && !archOk(kind, i, o, g.y, s)) continue;
          if (g) {
            if (kind) put(kind, x, g.y, z, s, g.e);
            break;
          }
        }
      }
    }
    // The forest behind it, and what grows elsewhere: forest dense, the odd
    // tree between the houses, reed in the wetland.
    const DENS = 0.36;
    for (let x = gx0 + 6; x < gx1 - 6; x += 5.2) {
      for (let z = gz0 + 6; z < gz1 - 6; z += 5.2) {
        const px = x + (fr() - 0.5) * 4.4;
        const pz = z + (fr() - 0.5) * 4.4;
        const c = RW.cover(px, pz);
        const kind = F.pick(region, c, fr);
        if (!kind) continue;
        // A region's own density for a class (F.density), only where its mix
        // gave a kind, so no region without one draws more.
        const dn = FORESTC(c) ? undefined : F.density(region, c);
        if (fr() > (FORESTC(c)           ? DENS :
                        dn !== undefined ? dn :
                        kind === 'reed'  ? 0.6 :
                                           0.07)) {
          continue;
        }
        // Lone meadow and scrub trees keep clear of the verge (4 m); scrub is
        // young: smaller.
        const g = spot(
            px, pz,
            kind === 'reed'      ? 0.3 :
                dn !== undefined ? 4 :
                                   2.6,
            kind !== 'reed');
        if (!g) continue;
        put(kind, px, g.y, pz,
            kind === 'reed'                 ? 0.8 + fr() * 0.4 :
                dn !== undefined && c === 5 ? 0.6 + fr() * 0.5 :
                                              size(),
            g.e);
      }
    }
    // Reed along the lake shores: within 6 m outside every water outline that
    // runs through the corridor.
    const inPoly = (P, x, z) => {
      let o = false;
      for (let a = 0, b = P.length - 1; a < P.length; b = a++) {
        const za = P[a][1];
        const zb = P[b][1];
        if ((za > z) !== (zb > z) &&
            x < P[a][0] + (P[b][0] - P[a][0]) * (z - za) / (zb - za)) {
          o = !o;
        }
      }
      return o;
    };
    for (const w of RW.water) {
      const P = w.poly;
      for (let a = 0, b = P.length - 1; a < P.length; b = a++) {
        const ax = P[b][0];
        const az = P[b][1];
        const dx = P[a][0] - ax;
        const dz = P[a][1] - az;
        const L = Math.hypot(dx, dz);
        if (L < 0.1) continue;
        if (!RW.inCorridor(ax, az) && !RW.inCorridor(P[a][0], P[a][1])) {
          continue;
        }
        for (let d = fr() * 2.5; d < L; d += 2.2 + fr() * 1.6) {
          const off = 0.6 + fr() * 5.2;
          const ex = ax + dx * d / L;
          const ez = az + dz * d / L;
          // The side of the edge that lies outside the water.
          for (const sgn of [1, -1]) {
            const x = ex - dz / L * off * sgn;
            const z = ez + dx / L * off * sgn;
            if (inPoly(P, x, z)) continue;
            const c = RW.cover(x, z);
            if (c === 11 || c === 12 || c === 13) break;
            const g = spot(x, z, 0.3, false);
            if (g) put('reed', x, g.y, z, 0.8 + fr() * 0.4, g.e);
            break;
          }
        }
      }
    }
  }
  // Read-only: the per-kind counts of the real-road flora.
  if (REAL) this.flora = {region: FLORA.region, n: FLORA.n};
  // Ultra low: three kinds of pine instead of five and two leaf trees
  // instead of four (each joins its neighbour of the same width or colour),
  // so every cell draws them in fewer calls. A look may have fewer kinds.
  if (UL) {
    for (const [L, a, b] of [
             [pines, 0, 1], [pines, 2, 3], [leafs, 0, 2], [leafs, 1, 3]]) {
      if (!L[b]) continue;
      for (const it of L[b]) {
        L[a].push(it);
      }
      L[b].length = 0;
    }
  }
  // A look with wind: the trees sway, the far cypresses and the landmark
  // cypress with them (swayMat); the wind blows off the sea.
  const WD = LK && LK.wind ?
      (SEA ? new THREE.Vector2(-SEA.dx, -SEA.dz) : new THREE.Vector2(1, 0)) :
      null;
  const pm = WD ? swayMat(true, WD, LK.wind.pine, UL) :
                  new THREE.MeshStandardMaterial(
                      {vertexColors: true, roughness: 1, flatShading: true});
  const lm = WD ?
      swayMat(false, WD, LK.wind.leaf, UL) :
      new THREE.MeshStandardMaterial({vertexColors: true, roughness: 1});
  let nP = 0;
  let nL = 0;
  // Trees throw shadows but take none: a crown is lit by the sun on its own
  // facets alone. Shadow-map shadows on such small, angled faces came out as
  // jagged patches that changed with every step of the map; this way a tree
  // looks the same from any distance.
  // Far away a pine is a few dozen pixels high: there it is drawn with
  // 4 tiers of 6 sides (58 triangles) instead of 7 of 9 (136). Same height,
  // width, colours and tint; its own random numbers, so nothing else in the
  // world moves. A cell switches once all of it is beyond PINE_FAR, far
  // outside the near shadow map, and the far shadow map was drawn with the
  // full trees.
  const PINE_FAR = TR ? 230 : UL ? 320 : 450;
  // A look has its own far shapes (the canyon's few dead trees have none).
  const pineFar =
      LK ? (LK.farOf ? pineG.map(LK.farOf) : null) : pineG.map((g, k) => {
        const q = g.userData.pine;
        return pineGeometry(AX.RNG(7100 + k), q.h, q.r0, 4, 6, q.tc);
      });
  // A leafy look: smooth material, its far versions from LK.leafy on.
  const leafyLod = (g) =>
      LK && LK.leafy && !UL ? {geo: leafyFar(g), d: LK.leafy} : null;
  pineG.forEach((g, k) => {
    if (LK && LK.leafy) {
      nP += instChunks(
          g, lm, pines[k], 130, true, 4, true, false, leafyLod(g), 'psBush');
      return;
    }
    nP += instChunks(
        g, pm, pines[k], 130, true, 24, true, false,
        pineFar ? {geo: pineFar[k], d: PINE_FAR} : null, 'psPine');
  });
  // A real road's leaf trees stand few and far between along kilometres of
  // road: bigger cells, fewer draw calls.
  leafG.forEach((g, k) => {
    nL += instChunks(
        g, lm, leafs[k],
        REAL               ? 260 :
            LK && LK.leafy ? 90 :
                             130,
        true, 14, true, false, leafyLod(g), 'psLeaf');
  });
  // The real road's own kinds (js/flora.js): the fir in the pine's material,
  // the broadleaves and the reed in the leaf tree's; each with its far
  // version from FLORA_FAR on (the fir's and the reed's nearer): thousands
  // of them stand along the road, where the pass has a few hundred leaf
  // trees. Cells of 220 m: fewer draw calls.
  let nFl = 0;
  const FLORA_FAR = TR ? 110 : UL ? 130 : 300;
  const FIR_FAR = TR ? 110 : UL ? 130 : 150;
  if (REAL) {
    for (const kind of AX.Flora.KINDS) {
      FLORA.kinds[kind].forEach((V, k) => {
        if (!V.list.length) return;
        const q = V.g.userData.flora;
        const fg = AX.Flora.geometry(
            kind, AX.RNG(7200 + k), q.h, {far: true, tone: q.tone});
        const reed = kind === 'reed';
        nFl += instChunks(
            V.g, kind === 'fir' ? pm : lm, V.list, 220, !reed, reed ? 3 : 24,
            true, false,
            {geo: fg,
             d: reed            ? 140 :
                 kind === 'fir' ? FIR_FAR :
                                  FLORA_FAR},
            'fl' + kind[0].toUpperCase() + kind.slice(1));
      });
    }
  }
  // ---- Leaves of the golden trees near the road: falling, lying underneath,
  // whirled up by passing bikes. Medium has fewer, Low none. Counts are fixed
  // per level; the camera's distance plays no part.
  this.leafFx = null;
  // A look without leaves gets none at all.
  if (QL > 0 && (!LK || LK.leaves)) {
    const lr = AX.RNG(9091);
    const LG = leafGeometry();
    const dens = QL === 2 ? 1 : 0.55;
    const WIND = [0.83, 0.55];
    const trees = [];
    leafs.forEach((L, k) => {
      const h = 7.5 + k * 1.3;
      const pal = k % 2 ? P.maple : P.gold;
      for (const [x, y, z, , sc2] of L) {
        const e = surf(x, z).e;
        if (e < 55) {
          trees.push(
              {x, y, z, cy: y + h * 0.66 * sc2, r: h * 0.3 * sc2, pal, e});
        }
      }
    });
    // A real road: its beeches and sycamores near the road let go of their
    // leaves, about as many trees as the pass has golden ones.
    if (REAL) {
      const cand = [];
      for (const kind of ['beech', 'sycamore']) {
        for (const V of FLORA.kinds[kind]) {
          const h = V.g.userData.flora.h;
          const pal = AX.Flora.colours(kind);
          for (const [x, y, z, , sc2] of V.list) {
            const e = surf(x, z).e;
            if (e < 30) {
              cand.push(
                  {x, y, z, cy: y + h * 0.62 * sc2, r: h * 0.28 * sc2, pal, e});
            }
          }
        }
      }
      const keep = Math.min(1, 280 / Math.max(1, cand.length));
      for (const c of cand) {
        if (lr() < keep) trees.push(c);
      }
    }
    // Where a leaf comes to rest: on the road ribbon inside the barriers, on
    // the ground outside; null where it must not lie.
    const rest = (x, z) => {
      if (covered(x, z) || nearStream(x, z)) return null;
      const g = surf(x, z);
      if (g.e < 0.3) {
        const i = t.nearest(x, z, -1);
        const lat = Math.abs(t.lateral(i, x, z));
        // A real road's verge: on its ground.
        if (REAL && lat > hw + 0.15) {
          return {y: g.y + 0.04, i: -1, road: false, lane: false};
        }
        return {y: t.py[i] + 0.05, i, road: true, lane: lat < hw - 0.15};
      }
      // In the meadow a leaf rests on top of the grass.
      return {y: g.y + 0.3, i: -1, road: false, lane: false};
    };
    const tone = new THREE.Color();
    const pick = (pal, dull) => tone.copy(pal[Math.floor(lr() * pal.length)])
                                    .lerp(P.trunk, dull)
                                    .multiplyScalar(0.82 + lr() * 0.3);
    // Falling.
    const A = [];
    const B = [];
    const Pp = [];
    const Cc = [];
    for (const tr of trees) {
      const n = Math.round((tr.e < 25 ? 10 : 5) * dens);
      for (let k = 0; k < n; k++) {
        for (let tries = 0; tries < 4; tries++) {
          const a = lr() * 6.283;
          const rr = tr.r * (0.3 + 0.7 * Math.sqrt(lr()));
          const ax = tr.x + Math.cos(a) * rr;
          const az = tr.z + Math.sin(a) * rr;
          const dr = 1.2 + lr() * 3.2;
          const bx = ax + WIND[0] * dr + (lr() - 0.5) * 1.6;
          const bz = az + WIND[1] * dr + (lr() - 0.5) * 1.6;
          const g = rest(bx, bz);
          // Never down onto the riding line: nothing drops through the helmet
          // camera's view.
          if (!g || g.lane) continue;
          A.push(ax, tr.cy + (lr() - 0.35) * tr.r * 0.8, az);
          B.push(bx, g.y, bz);
          Pp.push(lr(), 7 + lr() * 7, 0.22 + lr() * 0.3, lr());
          pick(tr.pal, 0.05);
          Cc.push(tone.r, tone.g, tone.b);
          break;
        }
      }
    }
    if (A.length) {
      const g = new THREE.InstancedBufferGeometry();
      g.setAttribute('position', LG.attributes.position);
      g.setAttribute('normal', LG.attributes.normal);
      g.setIndex(LG.index);
      g.setAttribute(
          'aA', new THREE.InstancedBufferAttribute(new Float32Array(A), 3));
      g.setAttribute(
          'aB', new THREE.InstancedBufferAttribute(new Float32Array(B), 3));
      g.setAttribute(
          'aP', new THREE.InstancedBufferAttribute(new Float32Array(Pp), 4));
      g.setAttribute(
          'aC', new THREE.InstancedBufferAttribute(new Float32Array(Cc), 3));
      g.instanceCount = A.length / 3;
      const m = new THREE.Mesh(g, fallingLeafMat());
      m.frustumCulled = false;
      m.receiveShadow = true;
      m.name = 'psLeavesFalling';
      sc.add(m);
    }
    // Lying: thick under the crown and a little downwind, thinner on the
    // riding line.
    const zone = new Float32Array(N);
    const lie = new Map();
    const lm2 = lyingLeafMat();
    const CL = 130;
    // On a circuit only every other tree's leaves reach the asphalt (picked
    // by where it stands, so always the same ones); the meadow keeps them
    // all.
    const bare = (tr) => {
      if (!LOOP) return false;
      const h = Math.sin(tr.x * 12.9898 + tr.z * 78.233) * 43758.5453;
      return h - Math.floor(h) < 0.5;
    };
    for (const tr of trees) {
      if (tr.e > 34) continue;
      const n = Math.round((tr.e < 22 ? 150 : 60) * (tr.r / 3) * dens);
      for (let k = 0; k < n; k++) {
        const a = lr() * 6.283;
        const rr = tr.r * 1.75 * Math.sqrt(lr());
        const x = tr.x + Math.cos(a) * rr + WIND[0] * tr.r * 0.5;
        const z = tr.z + Math.sin(a) * rr + WIND[1] * tr.r * 0.5;
        const g = rest(x, z);
        if (!g || (g.lane && lr() > 0.3) || (g.road && bare(tr))) continue;
        if (g.road) zone[g.i] += g.lane ? 1 : 0.5;
        const key = Math.floor(x / CL) + ',' + Math.floor(z / CL);
        (lie.get(key) || lie.set(key, []).get(key)).push([
          x,
          g.y,
          z,
          g.road ? 0.12 : 0.5,
          pick(tr.pal, 0.22).clone(),
        ]);
      }
    }
    // And blown out onto the road next to trees that stand close: along the
    // shoulder and into the near lane.
    for (const tr of trees) {
      if (tr.e > 18) continue;
      const i0 = t.nearest(tr.x, tr.z, -1);
      const dx = t.px[i0] - tr.x;
      const dz = t.pz[i0] - tr.z;
      const dl = Math.hypot(dx, dz) || 1;
      const ux = dx / dl;
      const uz = dz / dl;
      const n = Math.round(110 * dens * (1 - tr.e / 30));
      for (let k = 0; k < n; k++) {
        const d = tr.e + 0.4 + Math.pow(lr(), 1.4) * (hw * 1.5 + 1.5);
        const sp = (lr() - 0.5) * (7 + tr.r);
        const x = tr.x + ux * d - uz * sp;
        const z = tr.z + uz * d + ux * sp;
        const g = rest(x, z);
        if (!g || !g.road || (g.lane && lr() > 0.45) || bare(tr)) continue;
        zone[g.i] += g.lane ? 1 : 0.5;
        const key = Math.floor(x / CL) + ',' + Math.floor(z / CL);
        (lie.get(key) || lie.set(key, []).get(key)).push([
          x,
          g.y,
          z,
          0.12,
          pick(tr.pal, 0.22).clone(),
        ]);
      }
    }
    let nLie = 0;
    for (const [, L] of lie) {
      let x0 = 1e9;
      let x1 = -1e9;
      let y0 = 1e9;
      let y1 = -1e9;
      let z0 = 1e9;
      let z1 = -1e9;
      for (const [x, y, z] of L) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
        z0 = Math.min(z0, z);
        z1 = Math.max(z1, z);
      }
      const im = new THREE.InstancedMesh(
          shareGeo(
              LG, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2,
              Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2 + 3),
          lm2, L.length);
      L.forEach(([x, y, z, tilt, c], k) => {
        eu.set((lr() - 0.5) * tilt, lr() * 6.283, (lr() - 0.5) * tilt);
        qq.setFromEuler(eu);
        const s2 = 1.5 + lr() * 0.8;
        sv.set(s2, s2, s2);
        pv.set(x, y, z);
        m4.compose(pv, qq, sv);
        im.setMatrixAt(k, m4);
        im.setColorAt(k, c);
      });
      im.instanceMatrix.needsUpdate = true;
      im.instanceColor.needsUpdate = true;
      im.receiveShadow = true;
      im.name = 'psLeavesLying';
      sc.add(im);
      nLie += L.length;
    }
    // Whirled up: a small pool of leaves that a bike throws up where leaves
    // lie on the road. They start behind the rear wheel only.
    const NW = 160;
    const wm = new THREE.InstancedMesh(LG, lm2, NW);
    const W8 = new Float32Array(NW * 12);
    const wcol = new THREE.Color();
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let k = 0; k < NW; k++) {
      wm.setMatrixAt(k, zero);
      wm.setColorAt(k, wcol.setRGB(1, 1, 1));
    }
    wm.frustumCulled = false;
    wm.receiveShadow = true;
    wm.name = 'psLeavesWake';
    sc.add(wm);
    const zs = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      let v = 0;
      for (let o = -3; o <= 3; o++) {
        v += zone[clamp(i + o, 0, N - 1)];
      }
      zs[i] = v;
    }
    const both = P.gold.concat(P.maple);
    let wc = 0;
    let live = 0;
    this.leafFx = {
      falling: A.length / 3,
      lying: nLie,
      trees: trees.length,
      zone: zs,
      /**
       * Throws up a leaf behind a bike where leaves lie on the road (called
       * from js/game.js once per physics step).
       * @param {!Object} b The bike.
       * @param {number} rx Its rear contact point, x [m].
       * @param {number} rz Its rear contact point, z [m].
       * @param {number} y Road height there [m].
       */
      ride(b, rx, rz, y) {
        const d = zs[clamp(b.idx | 0, 0, N - 1)];
        if (d < 1 || b.speed < 6 || b.crashed) return;
        if (Math.random() > clamp(d / 14, 0.15, 1) *
                clamp(b.speed / 32, 0.25, 1) * (LOOP ? 0.14 : 0.42)) {
          return;
        }
        const k = wc;
        wc = (wc + 1) % NW;
        const o = k * 12;
        const c = Math.cos(b.yaw);
        const sn = Math.sin(b.yaw);
        const side = (Math.random() - 0.5) * 2;
        const sp = 1.6 + b.speed * 0.07;
        W8[o] = rx - sn * side * 0.45;
        W8[o + 1] = y + 0.06;
        W8[o + 2] = rz + c * side * 0.45;
        W8[o + 3] = c * b.speed * 0.2 - sn * side * sp;
        W8[o + 4] =
            LOOP ? 0.7 + Math.random() * 1.3 : 1.1 + Math.random() * 2.4;
        W8[o + 5] = sn * b.speed * 0.2 + c * side * sp;
        W8[o + 6] = W8[o + 7] = 2.0 + Math.random() * 1.4;
        W8[o + 8] = Math.random() * 6.283;
        W8[o + 9] = (Math.random() - 0.5) * 22;
        W8[o + 10] = y + 0.04;
        W8[o + 11] = Math.random() * 6.283;
        wm.setColorAt(
            k,
            wcol.copy(both[Math.floor(Math.random() * both.length)])
                .lerp(P.trunk, 0.15));
        wm.instanceColor.needsUpdate = true;
      },
      /**
       * Moves the whirled-up leaves on: they drift, spin, settle on the road
       * and fade out.
       * @param {number} dt Time step [s].
       */
      update(dt) {
        live = 0;
        const dr = Math.exp(-1.7 * dt);
        for (let k = 0; k < NW; k++) {
          const o = k * 12;
          if (W8[o + 6] <= 0) continue;
          W8[o + 6] -= dt;
          if (W8[o + 6] <= 0) {
            wm.setMatrixAt(k, zero);
            continue;
          }
          live++;
          const down = W8[o + 1] <= W8[o + 10] + 0.001 && W8[o + 4] <= 0;
          if (!down) {
            W8[o + 3] *= dr;
            W8[o + 5] *= dr;
            W8[o + 4] = Math.max(W8[o + 4] - 4.6 * dt, -1.5);
            W8[o] +=
                (W8[o + 3] + Math.sin(W8[o + 6] * 7 + W8[o + 11]) * 0.7) * dt;
            W8[o + 1] += W8[o + 4] * dt;
            W8[o + 2] +=
                (W8[o + 5] + Math.cos(W8[o + 6] * 6 + W8[o + 11]) * 0.7) * dt;
            W8[o + 8] += W8[o + 9] * dt;
            if (W8[o + 1] <= W8[o + 10]) {
              W8[o + 1] = W8[o + 10];
              W8[o + 4] = 0;
              W8[o + 6] = Math.min(W8[o + 6], 0.9);
            }
          }
          const f =
              Math.min(1, W8[o + 6] / 0.45, (W8[o + 7] - W8[o + 6]) / 0.06) *
              1.9;
          eu.set(
              down ? 0.1 : W8[o + 8], W8[o + 11], down ? 0 : W8[o + 8] * 0.7);
          qq.setFromEuler(eu);
          sv.set(f, f, f);
          pv.set(W8[o], W8[o + 1], W8[o + 2]);
          m4.compose(pv, qq, sv);
          wm.setMatrixAt(k, m4);
        }
        wm.instanceMatrix.needsUpdate = true;
      },
    };
  }
  // Far forest on the slopes of the outer ground: simple firs, no shadows.
  const farG = LK ?
      (LK.farKinds ?
           LK.farKinds(rng) :
           LK.farTrees ?
           [11, 12.5,
            14].map((h, k) => cypressGeometry(rng, h, 5, CYPRESS[k], true)) :
           []) :
      [0, 1, 2].map((k) => pineGeometry(rng, 14 + k * 2, 3.2, 3, 6));
  const far = farG.map(() => []);
  // A real road: no forest made up beyond its data. A look without far
  // trees: none.
  if (!REAL && farG.length) {
    for (let x = cx - 1400; x < cx + 1400; x += 9) {
      for (let z = cz - 1400; z < cz + 1400; z += 9) {
        if (x > gx0 + 10 && x < gx1 - 10 && z > gz0 + 10 && z < gz1 - 10) {
          continue;
        }
        const px = x + (rng() - 0.5) * 8;
        const pz = z + (rng() - 0.5) * 8;
        const d = dRoad(px, pz);
        if (d > 1100) continue;
        // A look: its far cypresses in loose clumps, fewer than the forest's
        // firs, none on the sea; none at all without farTrees.
        const f = forestJS(px, pz);
        const y = natAt(px, pz);
        if (LK ? !(LK.farTrees || LK.farKinds) || (SEA && y < SEA.level + 2) ||
                    f < 0.32 + 0.3 * smoothstep(500, 1100, d) :
                 f < 0.05 + 0.4 * smoothstep(500, 1100, d)) {
          continue;
        }
        const gy = natAt(px + 6, pz) - y;
        const gz = natAt(px, pz + 6) - y;
        if (Math.hypot(gy, gz) / 6 > 0.9) continue;
        const into = far[Math.floor(rng() * far.length)];
        const tree = [px, y - 0.6, pz, rng() * 6.283, 0.85 + rng() * 0.5];
        // Ultra low: about half of the far firs; Trash: under a third.
        if (!UL || thin() > (TR ? 0.7 : 0.45)) into.push(tree);
      }
    }
  }
  let nF = 0;
  farG.forEach((g, k) => {
    nF += instChunks(
        g, LK && LK.leafy ? lm : pm, far[k], 320, false, 26, true, false);
  });
  // A real road: the forest beyond the corridor's fine ground, on the 20 m
  // ring's land cover (the world file's far cover), out to FAR_REACH from
  // the road. Cheap trees (the far versions, no shadows) on the ring's ground
  // as drawn, so the slopes read as wooded; past them the ring's canopy
  // colour (terrainMat) carries the forest on.
  const farN = {};
  if (REAL && RW.rings[0].c) {
    const F = AX.Flora;
    const fr = FLORA.fr;
    const R = RW.rings[0];
    const FAR_REACH = 450;
    const INNER = 200;
    const SP = TR ? 30 : UL ? 24 : 16;
    const SPO = TR ? 38 : UL ? 30 : 21;
    // Metres from the road on the ring's nodes round it (every 4th sample is
    // close enough at 20 m).
    let bx0 = 1e9;
    let bx1 = -1e9;
    let bz0 = 1e9;
    let bz1 = -1e9;
    for (let i = 0; i < N; i++) {
      bx0 = Math.min(bx0, t.px[i]);
      bx1 = Math.max(bx1, t.px[i]);
      bz0 = Math.min(bz0, t.pz[i]);
      bz1 = Math.max(bz1, t.pz[i]);
    }
    const i0 = Math.max(0, Math.floor((bx0 - FAR_REACH - 40 - R.x0) / R.step));
    const i1 =
        Math.min(R.nx - 1, Math.ceil((bx1 + FAR_REACH + 40 - R.x0) / R.step));
    const j0 = Math.max(0, Math.floor((bz0 - FAR_REACH - 40 - R.z0) / R.step));
    const j1 =
        Math.min(R.nz - 1, Math.ceil((bz1 + FAR_REACH + 40 - R.z0) / R.step));
    const dw = i1 - i0 + 1;
    const D = new Float32Array(dw * (j1 - j0 + 1));
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const x = R.x0 + i * R.step;
        const z = R.z0 + j * R.step;
        let m = 1e18;
        for (let k = 0; k < N; k += 4) {
          const dx = t.px[k] - x;
          const dz = t.pz[k] - z;
          const d = dx * dx + dz * dz;
          if (d < m) m = d;
        }
        D[(j - j0) * dw + (i - i0)] = Math.sqrt(m);
      }
    }
    const dAt = (x, z) => {
      const i = clamp(Math.round((x - R.x0) / R.step), i0, i1);
      const j = clamp(Math.round((z - R.z0) / R.step), j0, j1);
      return D[(j - j0) * dw + (i - i0)];
    };
    // One shape per kind (the instance tints and sizes vary them): every list
    // is a draw call per cell.
    const FAR_SIZES = {fir: [15.5], beech: [12], sycamore: [10.5]};
    const farK = {spruce: [{g: farG[1], list: []}]};
    for (const k in FAR_SIZES) {
      farK[k] = FAR_SIZES[k].map(
          (h, q) =>
              ({g: F.geometry(k, AX.RNG(7300 + q), h, {far: true}), list: []}));
    }
    for (let x = R.x0 + i0 * R.step; x < R.x0 + i1 * R.step; x += SP) {
      for (let z = R.z0 + j0 * R.step; z < R.z0 + j1 * R.step; z += SP) {
        const px = x + (fr() - 0.5) * SP * 0.8;
        const pz = z + (fr() - 0.5) * SP * 0.8;
        // A denser band next to the corridor (where the near forest ends),
        // sparser beyond INNER metres from the road.
        const dr = dAt(px, pz);
        if (RW.inCorridor(px, pz) || dr > FAR_REACH ||
            (dr > INNER && fr() > (SP / SPO) ** 2)) {
          continue;
        }
        const c = RW.farCover(px, pz);
        if (!FORESTC(c)) continue;
        const y = RW.farGround(px, pz);
        if (isNaN(y)) continue;
        const ys = RW.farGround(px + 6, pz);
        const yz = RW.farGround(px, pz + 6);
        if (isNaN(ys) || isNaN(yz) || Math.hypot(ys - y, yz - y) / 6 > 1.6) {
          continue;
        }
        const kind = F.pick(FLORA.region, c, fr);
        const V = farK[kind];
        if (!V) continue;
        // Larger than near: a few of them must close the canopy.
        V[Math.floor(fr() * V.length)].list.push(
            [px, y - 0.6, pz, fr() * 6.283, 1.1 + fr() * 0.6]);
      }
    }
    for (const k in farK) {
      farN[k] = 0;
      for (const V of farK[k]) {
        farN[k] += instChunks(
            V.g, k === 'spruce' || k === 'fir' ? pm : lm, V.list, 480, false,
            26, true, false, null, 'flFar' + k[0].toUpperCase() + k.slice(1));
      }
      nF += farN[k];
    }
  }
  // Rocks: groups in the meadows, half sunk into the ground; bigger ones on
  // the steep bits.
  const rockG = [0, 1, 2, 3].map(() => rockGeometry(rng));
  const rocks = rockG.map(() => []);
  for (let k = 0, NG = (LK && LK.rockGroups) || 260; k < NG; k++) {
    const i = Math.floor(rng() * N);
    const sd = rng() < 0.5 ? 1 : -1;
    const d = 6 + rng() * 70;
    const cx2 = t.px[i] + t.nx[i] * sd * d;
    const cz2 = t.pz[i] + t.nz[i] * sd * d;
    const ng = 1 + Math.floor(rng() * 4);
    for (let j = 0; j < ng; j++) {
      const x = cx2 + (rng() - 0.5) * 8;
      const z = cz2 + (rng() - 0.5) * 8;
      const s = 0.45 + rng() * (j ? 0.9 : 1.9);
      const g = clearAt(x, z, s * 1.4 + 0.3);
      if (!g || nearStream(x, z)) continue;
      let y = g.y;
      // On a hillside of walls and meadows a rock sits on the lowest ground
      // under it.
      if (LK && LK.walls) {
        for (let a = 0; a < 8; a++) {
          y = Math.min(
              y,
              surf(x + Math.cos(a * 0.785) * s, z + Math.sin(a * 0.785) * s).y);
        }
      }
      rocks[k % 4].push([x, y - s * 0.3, z, rng() * 6.283, s]);
    }
  }
  // A real road: more groups where the land cover is rock or scree, on a
  // fifteenth of those 4 m cells.
  if (REAL) {
    const fr = FLORA.fr;
    for (const T of RW.tiles) {
      for (let j = 0, CN = (T.x1 - T.x0) / 4 + 1; j < CN; j++) {
        for (let k = 0; k < CN; k++) {
          const c = T.c[j * CN + k];
          if ((c !== 9 && c !== 10) || fr() > 1 / 15) continue;
          const ng = 1 + Math.floor(fr() * 4);
          for (let q = 0; q < ng; q++) {
            const x = T.x0 + k * 4 + (fr() - 0.5) * 8;
            const z = T.z0 + j * 4 + (fr() - 0.5) * 8;
            const s2 = 0.45 + fr() * (q ? 0.9 : 1.9);
            const g = clearAt(x, z, s2 * 1.4 + 0.3);
            if (!g) continue;
            rocks[(j + k + q) % 4].push(
                [x, g.y - s2 * 0.3, z, fr() * 6.283, s2]);
          }
        }
      }
    }
  }
  const rm = new THREE.MeshStandardMaterial(
      {color: K.wet ? wetJS(PQ.rock, WET.stone) : PQ.rock, roughness: 1});
  let nR = 0;
  rockG.forEach((g, k) => {
    nR += instChunks(g, rm, rocks[k], 200, true, 3, true);
  });

  // Grass in 24 m cells near the road, each cell thinned with distance at
  // run time (see update). The cells themselves are made as if drawn one by
  // one; then 2 x 2 of them are drawn as one (see below): a quarter of the
  // draw calls for the very same tufts.
  // A real road draws each cell on its own (GROUP 1). Its open meadows hold
  // grass on both sides out to the corridor's edge, and the GPU's time went
  // into the tufts' corners: a 48 m group in view was drawn whole, half of it
  // behind or beside the camera (Oberjoch, chase cam: about 97k tufts drawn
  // for 32k standing in the picture; per cell 62k). That was 0.24 ms on
  // average (up to 0.8) of a 9.4 ms frame (M1 Pro, Hoch, 2829 x 1837), for
  // 60-70 more draw calls. The same tufts, places and picture.
  // Not a plainer tuft for the far cells: it gave 0.27 ms more, but changed
  // every tuft of a cell by 2-3 px in the frame it switched.
  const tuft = tuftGeometry();
  const gm = grassMat(TR ? [55, 95] : UL ? [85, 140] : null, K.wet, WD, UL);
  const CELL = 24;
  const GROUP = REAL ? 1 : 2;
  const chunks = [];
  const grng = AX.RNG(555);
  const flGeo = new THREE.PlaneGeometry(0.06, 0.06);
  const flMat = new THREE.MeshStandardMaterial({
    roughness: 1,
    side: THREE.DoubleSide,
    emissive: new THREE.Color(0x2a2016),
  });
  // A flower is a few centimetres across: far away it would be a single
  // bright pixel that twinkles as you move. Like the grass it is drawn wider
  // with distance, and it shrinks to nothing between 70 and 105 m, so
  // flowers neither sparkle nor pop in.
  flMat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nfloat fcd = distance(instanceMatrix[3].xyz, cameraPosition); transformed *= (1.0 + fcd / 45.0) * (1.0 - smoothstep(70.0, 105.0, fcd));');
  };
  flMat.customProgramCacheKey = () => 'ps-flower';
  // SCRUB: a look whose grass is low bushes (the canyon).
  const groups = new Map();
  const SCRUB = LK && LK.scrub ? LK.scrub : null;
  const cellOf = new Map();
  for (const g of stripGrass) {
    const k =
        Math.floor((g[0] - gx0) / CELL) + ',' + Math.floor((g[2] - gz0) / CELL);
    (cellOf.get(k) || cellOf.set(k, []).get(k)).push(g);
  }
  let total = 0;
  for (let x0 = gx0; x0 < gx1; x0 += CELL) {
    for (let z0 = gz0; z0 < gz1; z0 += CELL) {
      if (REAL && !RW.inCorridor(x0, z0) && !RW.inCorridor(x0 + CELL, z0) &&
          !RW.inCorridor(x0, z0 + CELL) &&
          !RW.inCorridor(x0 + CELL, z0 + CELL)) {
        continue;
      }
      const mid = surf(x0 + CELL / 2, z0 + CELL / 2);
      const sg = cellOf.get(
          Math.round((x0 - gx0) / CELL) + ',' + Math.round((z0 - gz0) / CELL));
      if (mid.e > 130 + CELL && !sg) continue;
      const mats = [];
      const fl = [];
      const fc = [];
      const gn = [];
      let y0 = 1e9;
      let y1 = -1e9;
      // A fixed share per graphics level, the same at every distance.
      const cnt = Math.round(
          CELL * CELL * 9 *
          (TR ? 0.1 :
               UL       ? 0.25 :
               QL === 0 ? 0.5 :
               QL === 1 ? 0.75 :
                          1));
      // ws: the tuft drawn that much wider (a bush of the scrub).
      const put = (x, y, z, hgt, nx, ny, nz, ws) => {
        gn.push(nx, ny, nz);
        eu.set((rng() - 0.5) * 0.2, rng() * 6.283, (rng() - 0.5) * 0.2);
        qq.setFromEuler(eu);
        const wd = (0.9 + rng() * 0.35) * (ws || 1);
        sv.set(wd, hgt, wd);
        pv.set(x, y, z);
        m4.compose(pv, qq, sv);
        mats.push(m4.clone());
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
        // Trash: no flowers; nor in the scrub.
        if (rng() <
                Math.pow(
                    clamp((nA(x * 0.07 + 40, z * 0.07 - 13) - 0.2) * 1.6, 0, 1),
                    2) *
                    0.12 &&
            !TR && !SCRUB) {
          eu.set(-Math.PI / 2 + (rng() - 0.5) * 0.5, rng() * 6.283, 0);
          qq.setFromEuler(eu);
          const fs = 0.8 + rng() * 0.7;
          sv.set(fs, fs, fs);
          pv.set(x, y + hgt * 0.75 + 0.05, z);
          m4.compose(pv, qq, sv);
          fl.push(m4.clone());
          fc.push(
              P.flowers[Math.floor(Math.pow(rng(), 1.5) * P.flowers.length)]);
        }
      };
      const tall = (x, z) =>
          (0.45 + 0.35 * (0.5 + 0.5 * patchJS(x, z)) + 0.2 * rng()) *
          (1 - 0.35 * smoothstep(0.5, 1, dryJS(x, z)));
      for (let k = 0; k < cnt; k++) {
        const x = x0 + rng() * CELL;
        const z = z0 + rng() * CELL;
        const g = surf(x, z);
        const e = g.e;
        // None under the sea.
        if (SEA && g.y < SEA.level + 1) continue;
        // A real road: over the grass verge too (riding through it is fine), by
        // the room surf() gives (g.v): from half a metre past the asphalt (the
        // beaten earth at its edge stays bare), mown: short, and half as thick
        // as the meadow beside it. The verge runs along the whole road in full
        // view: full grass there cost a millisecond at the hairpins.
        const gv = REAL ? g.v : NaN;
        const room = gv === gv;
        if ((room ? gv < 0.45 || rng() < 0.5 : e < 0.32) || covered(x, z) ||
            (REAL && !RW.inCorridor(x, z))) {
          continue;
        }
        // The scrub: here and there a low bush of 2-4 tufts drawn wide and
        // short, on gentle ground past the barriers.
        if (SCRUB) {
          if (e < 1.5 || rng() > SCRUB.dens(x, z, e)) continue;
          const y = g.y;
          const gx = surf(x + 0.8, z).y - y;
          const gz = surf(x, z + 0.8).y - y;
          if (Math.hypot(gx, gz) / 0.8 > 0.8) continue;
          const nb = 2 + Math.floor(rng() * 3);
          const hb = 0.45 + rng() * 0.4;
          for (let c = 0; c < nb; c++) {
            const a = rng() * 6.283;
            const r = c ? 0.35 + rng() * 0.45 : 0;
            const bx = x + Math.cos(a) * r;
            const bz = z + Math.sin(a) * r;
            put(bx, surf(bx, bz).y - 0.03, bz, hb * (0.7 + rng() * 0.4), 0, 1,
                0, 2.1 + rng() * 0.8);
          }
          continue;
        }
        // Denser along the road, thinning into the forest; nothing deep in the
        // woods or on bare rock. A real road: the forest is where the land
        // cover says; under it hardly any grass, and none on water or paved
        // ground.
        const keep = e < 20 ? 1 :
            e < 45          ? 0.55 :
            e < 80          ? 0.3 :
            e < 130         ? 0.16 :
                              0;
        const rc = REAL ? RW.cover(x, z) : 0;
        if (REAL && (rc === 11 || rc === 13)) continue;
        if (rng() > keep *
                (1 -
                 (REAL ? (FORESTC(rc) ? 0.8 : 0) :
                         0.6 * smoothstep(0.3, 0.6, forestJS(x, z))) *
                     smoothstep(10, 25, e))) {
          continue;
        }
        if (nearStream(x, z) && g.y < natAt(x, z) - 0.2) continue;
        const y = g.y;
        const gx = surf(x + 0.8, z).y - y;
        const gz = surf(x, z + 0.8).y - y;
        if (Math.hypot(gx, gz) / 0.8 > 1.5) continue;
        const l = Math.hypot(gx / 0.8, 1, gz / 0.8);
        put(x, y - 0.02, z,
            tall(x, z) *
                (0.45 +
                 0.55 *
                     (room ? 0.25 * smoothstep(0.45, 1.4, gv) :
                             smoothstep(0.32, 1.2, e))),
            -gx / 0.8 / l, 1 / l, -gz / 0.8 / l);
      }
      if (sg) {
        for (const [x, y, z] of sg) {
          put(x, y, z, tall(x, z) * 0.9, 0, 1, 0);
        }
      }
      if (!mats.length) continue;
      // Shuffle the tufts of the cell (the wall-top ones came last and so
      // always appeared last), then number them: the queue for growing in.
      {
        const n = mats.length;
        const ord = Array.from({length: n}, (_, k) => k);
        for (let k = n - 1; k > 0; k--) {
          const j = Math.floor(grng() * (k + 1));
          const q = ord[k];
          ord[k] = ord[j];
          ord[j] = q;
        }
        const m2 = ord.map((k) => mats[k]);
        const g2 = new Float32Array(n * 3);
        ord.forEach((k, o) => {
          g2[o * 3] = gn[k * 3];
          g2[o * 3 + 1] = gn[k * 3 + 1];
          g2[o * 3 + 2] = gn[k * 3 + 2];
        });
        mats.length = 0;
        for (const mm of m2) {
          mats.push(mm);
        }
        gn.length = 0;
        for (let k = 0; k < g2.length; k++) {
          gn.push(g2[k]);
        }
      }
      // The cell's tufts with their place in its queue (aRk), kept for its
      // group.
      const ix = Math.round((x0 - gx0) / CELL);
      const iz = Math.round((z0 - gz0) / CELL);
      const gk = Math.floor(ix / GROUP) + ',' + Math.floor(iz / GROUP);
      const grp = groups.get(gk) ||
          groups
              .set(gk, {
                t: [],
                f: [],
                x0: 1e9,
                x1: -1e9,
                z0: 1e9,
                z1: -1e9,
                y0: 1e9,
                y1: -1e9,
              })
              .get(gk);
      {
        const n = mats.length;
        for (let k = 0; k < n; k++) {
          grp.t.push([
            (k + 0.5) / n,
            mats[k],
            gn[k * 3],
            gn[k * 3 + 1],
            gn[k * 3 + 2],
          ]);
        }
      }
      for (let k = 0; k < fl.length; k++) {
        grp.f.push([fl[k], fc[k]]);
      }
      grp.x0 = Math.min(grp.x0, x0);
      grp.x1 = Math.max(grp.x1, x0 + CELL);
      grp.z0 = Math.min(grp.z0, z0);
      grp.z1 = Math.max(grp.z1, z0 + CELL);
      grp.y0 = Math.min(grp.y0, y0);
      grp.y1 = Math.max(grp.y1, y1);
      total += mats.length;
    }
  }
  // Each group drawn at once. Its tufts in the order of their queue places,
  // so the first n of them (the count update() sets) hold every tuft the
  // shader lets grow (aRk below the growth of the nearest corner): the
  // cells' own queues, unchanged.
  for (const [, g] of groups) {
    g.t.sort((a, b) => a[0] - b[0]);
    const n = g.t.length;
    const cx = (g.x0 + g.x1) / 2;
    const cz = (g.z0 + g.z1) / 2;
    const hx = (g.x1 - g.x0) / 2;
    const hz = (g.z1 - g.z0) / 2;
    const rr = Math.hypot(hx, hz, (g.y1 - g.y0) / 2) + 2;
    const tg = shareGeo(tuft, cx, (g.y0 + g.y1) / 2, cz, rr);
    const gnA = new Float32Array(n * 3);
    const rk = new Float32Array(n);
    const gcA = new Float32Array(n * 3);
    const gc = [0, 0, 0];
    const im = new THREE.InstancedMesh(tg, gm, n);
    im.receiveShadow = true;
    im.frustumCulled = true;
    g.t.forEach(([r, mm, a, b, c], k) => {
      rk[k] = r;
      gnA[k * 3] = a;
      gnA[k * 3 + 1] = b;
      gnA[k * 3 + 2] = c;
      im.setMatrixAt(k, mm);
      if (SCRUB) {
        SCRUB.col(mm.elements[12], mm.elements[14], gc);
      } else {
        groundColJS(mm.elements[12], mm.elements[14], gc, PQ);
      }
      gcA.set(gc, k * 3);
    });
    tg.setAttribute('aGN', new THREE.InstancedBufferAttribute(gnA, 3));
    tg.setAttribute('aRk', new THREE.InstancedBufferAttribute(rk, 1));
    tg.setAttribute('aGC', new THREE.InstancedBufferAttribute(gcA, 3));
    im.instanceMatrix.needsUpdate = true;
    sc.add(im);
    let fim = null;
    if (g.f.length) {
      fim = new THREE.InstancedMesh(
          shareGeo(flGeo, cx, (g.y0 + g.y1) / 2, cz, rr), flMat, g.f.length);
      fim.frustumCulled = true;
      g.f.forEach(([mm, col], k) => {
        fim.setMatrixAt(k, mm);
        fim.setColorAt(k, col);
      });
      fim.instanceMatrix.needsUpdate = true;
      fim.instanceColor.needsUpdate = true;
      sc.add(fim);
    }
    chunks.push({
      x: cx,
      z: cz,
      hd: Math.hypot(hx, hz),
      im,
      cap: n,
      fim,
      fcap: g.f.length,
    });
  }
  // grassCut: where a group stops being drawn (the shader has flattened it
  // by then).
  this.styleChunks = chunks;
  this.grassCut = TR ? 100 : UL ? 145 : 235;
  this.styleInfo = {
    ms: Math.round(performance.now() - T0),
    grid: REAL ? this.fineInfo :
                 [gx1 - gx0, gz1 - gz0].map((v) => Math.round(v / 2) + 1),
    grass: total,
    chunks: chunks.length,
    pines: nP,
    leafs: nL,
    far: nF,
    rocks: nR,
    shadows: this.shadowInfo,
    leaves: this.leafFx ?
        [this.leafFx.trees, this.leafFx.falling, this.leafFx.lying] :
        0,
  };
  // marks: where the landmarks stand.
  if (LK) {
    this.styleInfo.look = LK.id;
    this.styleInfo.marks = MK && MK.info;
  }
  // Counts by kind, for the checks.
  if (REAL) {
    this.styleInfo.flora = {near: FLORA.n, far: farN, nearInstances: nFl};
  }
  // Draw the far shadow map now, while only the landscape is in the scene:
  // no bike's shadow gets fixed into it.
  {
    const rd = this.renderer;
    const rt = new THREE.WebGLRenderTarget(4, 4);
    const c0 = new THREE.PerspectiveCamera(10, 1, 0.1, 1);
    const prev = rd.getRenderTarget();
    c0.position.set(cx, -9000, cz);
    c0.updateMatrixWorld();
    rd.shadowMap.type = THREE.PCFSoftShadowMap;
    rd.setRenderTarget(rt);
    rd.render(sc, c0);
    rd.setRenderTarget(prev);
    rt.dispose();
  }
};

// ---------------- Renderer settings, per-frame work, the bike.
let brightOrig = null;
/**
 * Sets the renderer and post-processing up for the pass style (exposure,
 * glow from light only, bloom, vignette, the sky's saturation), or back to
 * the plain look.
 * @param {!THREE.WebGLRenderer} renderer The game's renderer.
 * @param {!Object} post The post-processing passes (mBright, mFinal).
 * @param {boolean} on Whether the world is drawn in the pass style.
 * @param {?Object} sky The world's sky preset (world.skyK), for its
 *     saturation.
 */
function applyRenderer(renderer, post, on, sky) {
  const mb = post.mBright;
  if (brightOrig == null) brightOrig = mb.fragmentShader;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  if (on) {
    renderer.toneMappingExposure = EXPOSURE;
    // Glow comes from light only (the sun, white highlights, brake light and
    // flame), never from a sunlit matt colour: a golden tree must not start
    // to shine as it fills more of the screen.
    mb.fragmentShader = brightOrig.replace(
        'gl_FragColor=vec4(c*smoothstep(0.80,1.0,l),1.0);',
        'float lm=dot(c,vec3(0.2126,0.7152,0.0722)); float em=c.r*(1.0-smoothstep(0.3,0.55,c.g)); gl_FragColor=vec4(c*smoothstep(0.93,1.0,max(lm,em)),1.0);');
    if (mb.fragmentShader === brightOrig) {
      console.warn('passstyle: glow pass not adjusted');
    }
    post.mFinal.uniforms.uBloom.value = 0.55;
    post.mFinal.uniforms.uVig.value = 0.24;
    post.mFinal.uniforms.uSat.value = sky ? sky.sat : 1.0;
  } else {
    renderer.toneMappingExposure = 1.0;
    mb.fragmentShader = brightOrig;
  }
  mb.needsUpdate = true;
}
/**
 * Per-frame work of a styled world: whirled-up leaves, drifting cloud
 * banks, the near shadow map, near/far tree swaps and how much grass each
 * group draws.
 * @param {!Object} world The styled world.
 * @param {!THREE.Vector3} cam The camera position.
 */
function update(world, cam) {
  const now = AX.windT.value;
  const dt = clamp(now - (world._psT == null ? now : world._psT), 0, 0.05);
  world._psT = now;
  if (world.leafFx) world.leafFx.update(dt);
  // The windmill's sails, a turn in about 13 s.
  if (world.sails) world.sails.rotation.z -= dt * 0.48;
  // About four metres a second out there: you only notice over a minute.
  if (world.cloudBanks) world.cloudBanks.rotation.y = AX.windT.value * 0.0011;
  // The near shadow map sits ahead of the camera: most of it covers what
  // you are riding toward.
  if (world.placeNear) {
    const f = world._focus;
    const dx = f.x - cam.x;
    const dz = f.z - cam.z;
    const l = Math.hypot(dx, dz);
    const k = l > 0.5 ? Math.min(1, l / 4) * 38 / l : 0;
    world.placeNear(f.x + dx * k, f.y, f.z + dz * k);
  }
  const rb = AX.RiderBatch && AX.RiderBatch.mat;
  if (rb && !rb.userData.psTame) {
    rb.userData.psTame = true;
    rb.roughness = 0.92;
    rb.envMapIntensity = 0.1;
    rimLight(rb);
    rb.needsUpdate = true;
  }
  const TL = world.treeLod;
  if (TL) {
    for (let k = 0; k < TL.length; k++) {
      const c = TL[k];
      const far = Math.hypot(c.x - cam.x, c.z - cam.z) - c.hd > c.d;
      c.near.visible = !far;
      c.far.visible = far;
    }
  }
  const L = world.styleChunks;
  if (!L) return;
  for (let k = 0; k < L.length; k++) {
    // From the cell's nearest corner: every tuft the shader lets grow is
    // within the count.
    const c = L[k];
    const d = Math.max(0, Math.hypot(c.x - cam.x, c.z - cam.z) - (c.hd || 17));
    const f = d > (world.grassCut || 235) ?
        0 :
        clamp((45 / Math.max(45, d)) ** 1.6, 0.1, 1);
    // A few more than are up: the shader lets each one grow in.
    c.im.visible = f > 0;
    c.im.count = Math.max(1, Math.min(c.cap, Math.ceil(c.cap * (f + 0.09))));
    // All of a cell's flowers or none; the shader has shrunk them away long
    // before.
    if (c.fim) c.fim.visible = d < 125;
  }
}
// Edge light on bike and rider: where a surface turns away from the camera
// on the sun's side, it catches a rim of the sun's colour. That lifts the
// dark leathers and tyres off the road. It depends only on the viewing
// angle, never on distance.
function rimLight(m) {
  if (m.userData.psRim || m.transparent) return;
  m.userData.psRim = true;
  const prev = m.onBeforeCompile;
  const key = m.customProgramCacheKey();
  m.onBeforeCompile = function(sh, r) {
    if (prev) prev.call(this, sh, r);
    sh.fragmentShader = sh.fragmentShader.replace(
        '#include <tonemapping_fragment>', `#if NUM_DIR_LIGHTS > 0
        { float rimF = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.0);
          float rimL = smoothstep(-0.3, 0.55, dot(normal, directionalLights[0].direction));
          gl_FragColor.rgb += directionalLights[0].color * (rimF * rimL * 0.15); }
        #endif
        #include <tonemapping_fragment>`);
  };
  m.customProgramCacheKey = () => key + '|ps-rim';
  m.needsUpdate = true;
}
/**
 * Tones a bike's materials down to the pass style: less reflection, rougher
 * and less metallic, a softer clear coat (the TEMPESTA's paint: its
 * highlight as soft as the rest), and the rim light.
 * @param {!THREE.Object3D} root The bike's root object.
 */
function tameBike(root) {
  root.traverse((o) => {
    if (!o.material) return;
    for (const m of [].concat(o.material)) {
      if (!m.isMeshStandardMaterial || m.userData.psTame) continue;
      m.userData.psTame = true;
      m.envMapIntensity = 0.25;
      if (!m.transparent && m.roughness > 0.1) {
        m.roughness = Math.max(m.roughness, 0.6);
      }
      m.metalness *= 0.5;
      if (m.clearcoat) {
        m.clearcoat *= 0.5;
        m.clearcoatRoughness = Math.max(m.clearcoatRoughness, 0.6);
      }
      rimLight(m);
    }
  });
}
AX.PassStyle = {
  applyRenderer,
  update,
  tameBike,
  SUN,
  P,
  SKIES,
};
})();

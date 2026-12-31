// Sun shadows for every built-in lit material, without changes to them:
//   dir light 0 = sun, near map; dir light 1 = zero-colour carrier of the far map; plus the terrain/cloud shadow field (any distance).
import * as THREE from 'three';

// Shared by reference through UniformsUtils.clone: clone() returns the same object.
const same = o => { o.clone = () => o; return o; };
export const G = {
  tsField: { value: same(new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1)) },
  tsA: { value: same(new THREE.Vector4(0, 0, 0, 0)) },     // x: field on, y: frame jitter, z: far map on, w: cloud shadow strength
};
G.tsField.value.needsUpdate = true;

let patched = false;
export function patchShaders() {
  if (patched) return; patched = true;
  const C = THREE.ShaderChunk;
  const rep = (chunk, a, b) => { if (!C[chunk].includes(a)) { console.warn('pipeline: shader patch miss in ' + chunk); return; } C[chunk] = C[chunk].split(a).join(b); };
  // Rotate the PCF kernel every frame; TAA integrates it into a smooth penumbra.
  rep('shadowmap_pars_fragment', 'float phi = interleavedGradientNoise( gl_FragCoord.xy ) * PI2;', 'float phi = interleavedGradientNoise( gl_FragCoord.xy + tsA.y ) * PI2;');
  C.shadowmap_pars_fragment = `
  #ifndef TS_FIELD
  #define TS_FIELD
  uniform sampler2D tsField; uniform vec4 tsA;
  float tsFieldShadow( vec3 w ) {
    if ( tsA.x < .5 ) return 1.0;
    vec4 f = textureLod( tsField, ( w.xz + 1024. ) / 2048., 0. );
    float s = smoothstep( -f.g, f.g, w.y + .4 - f.r );
    return s * mix( 1.0, f.b, tsA.w );
  }
  #endif
  ` + C.shadowmap_pars_fragment;
  const src = C.lights_fragment_begin, a = src.indexOf('#if ( NUM_DIR_LIGHTS > 0 )'), b = src.indexOf('#if ( NUM_RECT_AREA_LIGHTS > 0 )');
  if (a < 0 || b < 0) { console.warn('pipeline: light patch miss'); return; }
  C.lights_fragment_begin = src.slice(0, a) + `
#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_DIR_LIGHTS; i ++ ) {
		#if ( UNROLLED_LOOP_INDEX == 0 )
		getDirectionalLightInfo( directionalLights[ i ], directLight );
		{
			vec3 tsW = ( vec4( geometryPosition - viewMatrix[ 3 ].xyz, 0. ) * viewMatrix ).xyz;
			float tsS = tsFieldShadow( tsW );
			#if defined( USE_SHADOWMAP ) && ( NUM_DIR_LIGHT_SHADOWS > 0 )
			if ( receiveShadow && tsS > .003 ) {
				vec2 tsE = abs( vDirectionalShadowCoord[ 0 ].xy - .5 ) * 2.; float tsF = smoothstep( .86, .99, max( tsE.x, tsE.y ) ), tsN = 1., tsM = 1.;
				if ( tsF < 1. ) tsN = getShadow( directionalShadowMap[ 0 ], directionalLightShadows[ 0 ].shadowMapSize, 1., directionalLightShadows[ 0 ].shadowBias, directionalLightShadows[ 0 ].shadowRadius, vDirectionalShadowCoord[ 0 ] );
				#if NUM_DIR_LIGHT_SHADOWS > 1
				if ( tsF > 0. ) { tsM = getShadow( directionalShadowMap[ 1 ], directionalLightShadows[ 1 ].shadowMapSize, 1., directionalLightShadows[ 1 ].shadowBias, directionalLightShadows[ 1 ].shadowRadius, vDirectionalShadowCoord[ 1 ] );
					tsE = abs( vDirectionalShadowCoord[ 1 ].xy - .5 ) * 2.; tsM = mix( tsM, 1., smoothstep( .88, .99, max( tsE.x, tsE.y ) ) ); }
				#endif
				tsS *= mix( tsN, tsM, tsF );
			}
			#endif
			directLight.color *= tsS;
		}
		RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
		#elif ( NUM_DIR_LIGHT_SHADOWS < 2 ) || ( UNROLLED_LOOP_INDEX > 1 )
		getDirectionalLightInfo( directionalLights[ i ], directLight );
		RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
		#endif
	}
	#pragma unroll_loop_end
#endif
` + src.slice(b);
  for (const k of ['standard', 'physical', 'lambert', 'phong', 'toon', 'shadow']) if (THREE.ShaderLib[k]) Object.assign(THREE.ShaderLib[k].uniforms, G);
  Object.assign(THREE.UniformsLib.lights, G);   // custom ShaderMaterials that merge UniformsLib.lights
}

export function setFieldTexture(tex) { same(tex); tex.isRenderTargetTexture = false; G.tsField.value = tex; }

export function createSunShadows(ctx) {
  const mk = (size, half, name) => {
    const l = new THREE.DirectionalLight(0xffffff, 0); l.name = name; l.castShadow = true;
    const s = l.shadow; s.mapSize.set(size, size); s.camera.layers.enable(31);       // mask beyond layer 0 => three uses the shadow camera's own layers, so grass and water are skipped
    s.autoUpdate = false; ctx.scene.add(l, l.target);
    const o = { l, half, size, c: new THREE.Vector3(1e9, 0, 0), age: 1e9 }; setExtent(o); return o;
  };
  const setExtent = o => {
    const c = o.l.shadow.camera, h = o.half; c.left = c.bottom = -h; c.right = c.top = h; const reach = o.reach = h > 300 ? 1300 : 550; c.near = 1; c.far = reach * 2; c.updateProjectionMatrix();
    const texel = 2 * h / o.size; o.l.shadow.normalBias = texel * 1.6; o.l.shadow.bias = -(0.02 + texel * 0.6) / (reach * 2); o.l.shadow.radius = o === near ? 2.4 : 1.6;
  };
  let near = null, far = null;
  near = mk(4096, 88, 'sun'); setExtent(near); far = mk(4096, 750, 'sun-far');
  const x = new THREE.Vector3(), y = new THREE.Vector3(), z = new THREE.Vector3(), p = new THREE.Vector3(), f = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), lastDir = new THREE.Vector3();
  const place = (o, dir, c) => {
    z.copy(dir); x.crossVectors(up, z).normalize(); y.crossVectors(z, x);
    const t = 2 * o.half / o.size, a = Math.round(c.dot(x) / t) * t, b = Math.round(c.dot(y) / t) * t, d = Math.round(c.dot(z));
    o.l.target.position.set(0, 0, 0).addScaledVector(x, a).addScaledVector(y, b).addScaledVector(z, d);
    o.l.position.copy(o.l.target.position).addScaledVector(z, o.reach); o.l.updateMatrixWorld(); o.l.target.updateMatrixWorld();
  };
  return {
    near: near.l, far: far.l,
    setSizes(n, fr, useFar) {
      for (const [o, s] of [[near, n], [far, fr]]) if (o.size !== s) { o.size = s; o.l.shadow.mapSize.set(s, s); setExtent(o); }
      far.l.castShadow = useFar; far.age = 1e9; G.tsA.value.z = useFar ? 1 : 0;
      far.l.visible = useFar;
    },
    update(dir, camera) {
      camera.getWorldDirection(f); f.y = 0; if (f.lengthSq() < 1e-6) f.set(0, 0, 1); f.normalize();
      p.setFromMatrixPosition(camera.matrixWorld).addScaledVector(f, near.half * 0.62);
      const g = ctx.terrain?.heightAt?.(p.x, p.z); if (Number.isFinite(g)) p.y = Math.max(g, p.y - 60);
      place(near, dir, p); near.l.shadow.needsUpdate = true;
      if (far.l.visible) {
        p.addScaledVector(f, 420); p.x = Math.round(p.x / 40) * 40; p.z = Math.round(p.z / 40) * 40; p.y = Math.round(p.y / 40) * 40; far.age++;
        if (!p.equals(far.c) || far.age > 40 || dir.angleTo(lastDir) > 0.002) { far.c.copy(p); lastDir.copy(dir); far.age = 0; place(far, dir, p); far.l.shadow.needsUpdate = true; }
      }
    },
    refresh() { far.age = 1e9; },
  };
}

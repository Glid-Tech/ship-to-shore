// The harbor: one large plane at the water line. A standard material with a low roughness mirrors the baked sky
// (scene.environment) and takes the key light's glint, so the water always agrees with the look. Its normal is ruffled
// in the shader by a handful of traveling swells and a finer chop, all functions of film time, so any moment renders
// the same. It is opaque and writes depth, so the air and depth of field treat it as ground.
import * as THREE from 'three';

export function makeWater({ y = -4.5, size = 30000, color = '#0b1b22' } = {}) {
  const uTime = { value: 0 };
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.16, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uTime;
    sh.vertexShader = 'varying vec3 vWw;\n' + sh.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n vWw = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = 'varying vec3 vWw; uniform float uTime;\n' + sh.fragmentShader
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { vec2 p = vWw.xz; float t = uTime; vec2 g = vec2(0.0);
          // swells: direction, wavelength (m), amplitude (m); deep-water speed from the wavelength
          const int N = 7;
          vec3 W[N]; W[0] = vec3(0.93, 0.36, 14.0); W[1] = vec3(0.6, 0.8, 9.0); W[2] = vec3(-0.35, 0.94, 6.3); W[3] = vec3(0.98, -0.2, 4.1);
          W[4] = vec3(0.2, 0.98, 2.7); W[5] = vec3(-0.8, 0.6, 1.8); W[6] = vec3(0.7, -0.71, 1.15);
          for (int i = 0; i < N; i++) {
            vec2 d = normalize(W[i].xy); float L = W[i].z, k = 6.2831853 / L, w = sqrt(9.81 * k), A = L * 0.0065;
            g += d * (A * k * cos(k * dot(d, p) - w * t + float(i) * 1.7));
          }
          float dist = length(vWw - cameraPosition);
          g *= 1.0 - 0.85 * smoothstep(120.0, 1800.0, dist);
          vec3 nW = normalize(vec3(-g.x, 1.0, -g.y));
          normal = normalize((viewMatrix * vec4(nW, 0.0)).xyz); }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.34, smoothstep(300.0, 4000.0, length(vWw - cameraPosition)));`);
  };
  const g = new THREE.PlaneGeometry(size, size, 1, 1); g.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(g, m);
  mesh.position.y = y; mesh.receiveShadow = true;
  mesh.userData.set = (T) => { uTime.value = T; };
  return mesh;
}

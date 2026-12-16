// 世界座標的層理與礦脈。三角波避免高頻 sin 在遠離原點時產生雜點。
export const STONE_LAYERS = `
float foldWave(float v) {
  float t = abs(fract(v)*2.0-1.0);
  return t*t*(3.0-2.0*t);
}
vec3 stoneLayers(vec3 p, float depth) {
  float x = p.x + p.z * 0.36;
  float fold = foldWave(x*0.052+p.y*0.021);
  float split = foldWave(x*0.113 - p.y*0.038 + fold*0.34);
  float pocket = foldWave(p.y*0.087 - x*0.031 + split*0.41);
  float h = p.y*0.21 + x*0.03 + fold*0.35 + split*0.16 + pocket*0.39;
  float band = foldWave(h);
  float seam = smoothstep(0.86,0.99,band) * (0.18 + 0.82*pocket);
  float vein = smoothstep(0.94,1.0,foldWave(h*1.73 + split*0.43)) * (1.0-pocket);
  float shade = 0.77 + 0.24*split + 0.13*pocket + 0.09*band - seam*0.23 + vein*0.15;
  return mix(vec3(1.0),vec3(0.49,0.79,0.91),depth)*shade;
}`

export const ROCK_POSITION = `
#include <begin_vertex>
vStonePos = (modelMatrix * vec4(transformed,1.0)).xyz;`

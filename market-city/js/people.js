/* Walking, waiting, riding and seated people. Every figure is one mesh per kind, drawn many times;
   the graphics card bends the limbs from a small table of poses worked out here. */
const People = (() => {
  const B = ['pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'head', ...['l', 'r'].flatMap(s => ['clavicle', 'upperarm', 'lowerarm', 'hand', 'thigh', 'calf', 'foot', 'ball'].map(b => b + '_' + s)), 'cape1', 'cape2', 'cape3'], ix = Object.fromEntries(B.map((b, i) => [b, i])), N = 32, TAU = Math.PI * 2;
  const bytes = (s, T) => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return new T(u.buffer); };
  const curve = pts => { // smooth loop through [phase, value] points
    const n = pts.length; return x => { x = ((x % 1) + 1) % 1; let i = n - 1; while (i > 0 && pts[i][0] > x) i--; const g = k => { const q = ((k % n) + n) % n; return [pts[q][0] + Math.floor(k / n), pts[q][1]]; }, [a, b, c, d] = [g(i - 1), g(i), g(i + 1), g(i + 2)], h = c[0] - b[0], u = (x - b[0]) / h, m = (c[1] - a[1]) / (c[0] - a[0]) * h, k = (d[1] - b[1]) / (d[0] - b[0]) * h, u2 = u * u, u3 = u2 * u; return (2 * u3 - 3 * u2 + 1) * b[1] + (u3 - 2 * u2 + u) * m + (3 * u2 - 2 * u3) * c[1] + (u3 - u2) * k; }; };
  const hip = curve([[0, 27], [.1, 23], [.3, 5], [.5, -11], [.6, -6], [.75, 19], [.87, 31]]), knee = curve([[0, 4], [.12, 15], [.3, 6], [.45, 7], [.6, 37], [.72, 60], [.87, 25], [.97, 4]]), ankle = curve([[0, 0], [.08, -6], [.3, 6], [.47, 11], [.62, -17], [.75, -2], [.9, 2]]);
  const S = x => Math.sin(x * TAU), C = x => Math.cos(x * TAU), sides = [['l', 1, 0], ['r', -1, .5]];
  /* poses: turns in degrees about x (nod), y (turn) and z (tilt); figures face +z with their left at +x */
  const CLIPS = {
    walk(p, r) { r.pelvis = [0, -5 * C(p), 2.5 * S(p)]; r.spine_01 = [2, 3 * C(p), -1.5 * S(p)]; r.spine_03 = [2, 7 * C(p), -1 * S(p)]; r.neck_01 = [-2, -3 * C(p), 0]; r.head = [-2, -2 * C(p), 0]; for (const [s, k, o] of sides) { const q = p + o; r['thigh_' + s] = [-hip(q), 0, k * 1.5]; r['calf_' + s] = [knee(q), 0, 0]; r['foot_' + s] = [-ankle(q), 0, 0]; r['ball_' + s] = [-Math.max(0, S(q - .32)) * 16, 0, 0]; r['upperarm_' + s] = [19 * C(q) - 1, 0, k * 4]; r['lowerarm_' + s] = [-14 + 11 * C(q), 0, 0]; } r.cape1 = [5 + 2 * C(p * 2), 0, 0]; r.cape2 = [4 + 3 * C(p * 2 - .15), 0, 2 * S(p)]; r.cape3 = [2 + 4 * C(p * 2 - .3), 0, 3 * S(p - .1)]; return [.02 * S(p + .03), 0, 0]; },
    stand(p, r) { r.pelvis = [0, 0, 1.6 * S(p)]; r.spine_01 = [.8 * S(p * 4), 0, -2 * S(p)]; r.spine_03 = [.9 * S(p * 4), 3 * S(p), 0]; r.neck_01 = [1, 9 * S(p + .1), 0]; r.head = [2 + 2 * S(p * 2), 17 * S(p + .1), 0]; for (const [s, k] of sides) { r['thigh_' + s] = [-1, 0, k * 3 - 1.6 * S(p)]; r['calf_' + s] = [2 + Math.max(0, k * S(p)) * 5, 0, 0]; r['foot_' + s] = [-1, 0, -k * 2]; r['upperarm_' + s] = [6, 0, k * 8]; r['lowerarm_' + s] = [-34, k * -22, 0]; } return [.018 * S(p), 0, 0]; },
    listen(p, r) { CLIPS.stand(p, r); r.upperarm_l = [-48 + 2 * S(p), 0, 22]; r.lowerarm_l = [-118, -34, 0]; r.head = [5, 20 * S(p + .1), 6]; return [.018 * S(p), 0, 0]; },
    talk(p, r) { CLIPS.stand(p, r); r.upperarm_r = [-18 - 9 * S(p * 2), 0, -10]; r.lowerarm_r = [-74 - 12 * S(p * 3), 30 + 14 * S(p * 2), 0]; r.head = [2 + 4 * S(p * 3), 12 * S(p), 0]; return [.018 * S(p), 0, 0]; },
    ride(p, r) { r.pelvis = [44, 0, 0]; r.spine_01 = [6, 0, 0]; r.spine_03 = [8 + S(p), 0, 0]; r.neck_01 = [-24, 0, 0]; r.head = [-28, 8 * S(p), 0]; for (const [s, k] of sides) { r['thigh_' + s] = [-46, 0, k * 6]; r['calf_' + s] = [66 + 3 * S(p), 0, 0]; r['foot_' + s] = [32, 0, 0]; r['upperarm_' + s] = [-70, 0, k * -5]; r['lowerarm_' + s] = [-24, k * -12, 0]; } r.cape1 = [18 + 5 * S(p * 3), 0, 0]; r.cape2 = [12 + 12 * S(p * 3 - .22), 0, 4 * S(p * 2)]; r.cape3 = [6 + 18 * S(p * 3 - .44), 0, 6 * S(p * 2 - .2)]; return [0, 0, 0]; },
    desk(p, r) { r.pelvis = [-4, 0, 0]; r.spine_01 = [5, 0, 0]; r.spine_03 = [7 + .8 * S(p * 2), 0, 0]; r.neck_01 = [-3, 7 * S(p), 0]; r.head = [-5 + 2 * S(p * 2), 13 * S(p), 0]; for (const [s, k, o] of sides) { r['thigh_' + s] = [-84, 0, k * 5]; r['calf_' + s] = [82, 0, 0]; r['foot_' + s] = [0, 0, 0]; r['upperarm_' + s] = [-31 + 1.5 * S(p * 6 + o), 0, k * 7]; r['lowerarm_' + s] = [-58 + 2.5 * S(p * 9 + o), k * -14, 0]; r['hand_' + s] = [4 * S(p * 12 + o), 0, 0]; } r.cape1 = [2, 0, 0]; return [0, 0, 0]; },
    cast(p, r) { CLIPS.desk(p, r); r.upperarm_r = [-52 + 6 * S(p * 2), 0, -12]; r.lowerarm_r = [-52 + 14 * S(p * 2 + .2), 20 * S(p * 2), 0]; r.hand_r = [-14 + 12 * S(p * 4), 0, 0]; return [0, 0, 0]; }
  }, NAMES = Object.keys(CLIPS), GROUNDED = { walk: 1, stand: 1, listen: 1, talk: 1 };

  /* turn the poses into bone matrices for one figure */
  function table(d) {
    const W = B.length * 3, out = new Float32Array(W * N * NAMES.length * 4), H = B.map((_, i) => V(d.h[i * 3], d.h[i * 3 + 1], d.h[i * 3 + 2])), M = B.map(() => new THREE.Matrix4()), q = new THREE.Quaternion(), e = new THREE.Euler(), t = new THREE.Matrix4(), v = V(), D = Math.PI / 180, floor = H[ix.ball_l].y; let stride = 0;
    NAMES.forEach((n, c) => { for (let f = 0; f < N; f++) {
      const r = {}, root = CLIPS[n](f / N, r);
      B.forEach((b, i) => { const [x, y, z] = r[b] || [0, 0, 0], h = H[i], m = M[i]; q.setFromEuler(e.set(x * D, y * D, z * D, 'YXZ')); m.makeTranslation(h.x, h.y, h.z).multiply(t.makeRotationFromQuaternion(q)).multiply(t.makeTranslation(-h.x, -h.y, -h.z)); if (d.par[i] >= 0) m.premultiply(M[d.par[i]]); else m.premultiply(t.makeTranslation(...root)); });
      if (GROUNDED[n]) { let low = 9; for (const s of 'lr') { const heel = H[ix['foot_' + s]]; low = Math.min(low, v.copy(H[ix['ball_' + s]]).applyMatrix4(M[ix['foot_' + s]]).y - floor, v.set(heel.x, floor, heel.z - .05).applyMatrix4(M[ix['foot_' + s]]).y - floor); } M.forEach(m => m.premultiply(t.makeTranslation(0, -low, 0))); }
      if (n === 'walk') { const z = s => v.copy(H[ix['foot_' + s]]).applyMatrix4(M[ix['calf_' + s]]).z; stride = Math.max(stride, z('l') - z('r')); }
      M.forEach((m, i) => { const a = m.elements; for (let k = 0; k < 3; k++) out.set([a[k], a[4 + k], a[8 + k], a[12 + k]], ((c * N + f) * W + i * 3 + k) * 4); });
    } });
    const tex = new THREE.DataTexture(out, W, N * NAMES.length, THREE.RGBAFormat, THREE.FloatType); tex.needsUpdate = true; return { tex, out, W, stride: stride * 2, hip: H[ix.pelvis].y, H };
  }
  const time = { value: 0 }, kinds = {};
  function kind(pack, name) {
    return kinds[name] || (kinds[name] = Assets.load(pack).then(async p => {
      const d = p[name], g = new THREE.BufferGeometry(), pos = bytes(d.p, Int16Array), f = new Float32Array(pos.length); for (let i = 0; i < f.length; i++) f[i] = pos[i] / 32767 * 2.5;
      g.setAttribute('position', new THREE.BufferAttribute(f, 3)); g.setAttribute('normal', new THREE.BufferAttribute(bytes(d.n, Int8Array), 3, true)); g.setAttribute('uv', new THREE.BufferAttribute(bytes(d.u, Uint16Array), 2, true)); g.setAttribute('skB', new THREE.BufferAttribute(bytes(d.b, Uint8Array), 4)); g.setAttribute('skW', new THREE.BufferAttribute(bytes(d.w, Uint8Array), 4, true)); g.setIndex(new THREE.BufferAttribute(bytes(d.i, Uint16Array), 1));
      const map = await Assets.texture(d.t, true), clips = table(d), m = new THREE.MeshStandardMaterial({ map, roughness: .82, alphaTest: .5, side: 2 });
      m.onBeforeCompile = s => { s.uniforms.clipT = { value: clips.tex }; s.uniforms.now = time;
        s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
          attribute vec4 skB,skW;attribute vec3 anim;uniform highp sampler2D clipT;uniform float now;
          mat4 pose(float b,int f){int x=int(b+.5)*3;return transpose(mat4(texelFetch(clipT,ivec2(x,f),0),texelFetch(clipT,ivec2(x+1,f),0),texelFetch(clipT,ivec2(x+2,f),0),vec4(0,0,0,1)));}
          mat4 body(){float u=fract(anim.x+now*anim.z)*${N}.;int a=int(u),r=int(anim.y+.5)*${N},f0=r+a%${N},f1=r+(a+1)%${N};mat4 A=mat4(0.),Z=mat4(0.);for(int i=0;i<4;i++){if(skW[i]>.004){A+=pose(skB[i],f0)*skW[i];Z+=pose(skB[i],f1)*skW[i];}}float k=fract(u);return A*(1.-k)+Z*k;}`)
          .replace('#include <beginnormal_vertex>', 'mat4 bodyM=body();vec3 objectNormal=mat3(bodyM)*normal;').replace('#include <begin_vertex>', 'vec3 transformed=(bodyM*vec4(position,1.)).xyz;'); };
      return { g, m, clips, stride: clips.stride };
    }));
  }
  /* a crowd of one kind; list items are { clip, phase, speed } and are placed with set(i, x, y, z, turn, scale, lean) */
  async function crowd(pack, name, list, parent) {
    const k = await kind(pack, name), g = k.g.clone(), a = new Float32Array(list.length * 3); list.forEach((q, i) => a.set([q.phase || 0, NAMES.indexOf(q.clip), q.speed || 0], i * 3)); g.setAttribute('anim', new THREE.InstancedBufferAttribute(a, 3));
    const m = new THREE.InstancedMesh(g, k.m, list.length), o = new THREE.Object3D(); m.frustumCulled = false; o.rotation.order = 'YXZ'; parent.add(m);
    const bone = (name, i = 0) => { // where a joint is now, in the figure's own space
      const q = list[i], u = (((q.phase || 0) + time.value * (q.speed || 0)) % 1) * N, f = u | 0, C = k.clips, at = r => ((NAMES.indexOf(q.clip) * N + r % N) * C.W + ix[name] * 3) * 4, A = at(f), Z = at(f + 1), w = u - f, e = Array.from({ length: 12 }, (_, j) => C.out[A + j] * (1 - w) + C.out[Z + j] * w); return new THREE.Matrix4().set(...e, 0, 0, 0, 1); };
    const HR = k.clips.H[ix.hand_r]; return { m, bone, grip: [HR.x - .01, HR.y - .09, HR.z + .02], hip: k.clips.hip, stride: k.stride, set(i, x, y, z, turn = 0, s = 1, lean = 0) { o.position.set(x, y, z); o.rotation.set(0, turn, lean); o.scale.setScalar(s); o.updateMatrix(); m.setMatrixAt(i, o.matrix); m.instanceMatrix.needsUpdate = true; } };
  }
  /* people about town. Walkers follow the ring roads and go up and down the spokes, at the pace their
     legs suggest; others stand talking in pairs. mix: { kind: [walkers, standers, clip for standers] } */
  function stroll({ pack, parent, ticks, mix, side, scale, meet }) {
    const RINGS = World.RINGS, shade = Models.blob(), spots = meet.slice(); let nth = 0;
    return Promise.all(Object.entries(mix).map(async ([name, [w, n, clip]]) => {
      const list = [], pace = [], stand = [];
      for (let i = 0; i < w; i++) { const j = nth++, sp = .86 + rnd() * .2; list.push({ clip: 'walk', phase: rnd(), speed: sp }); pace.push({ sp, s: scale * (.95 + rnd() * .1), p: rnd(), dir: j % 2 ? 1 : -1, off: side[0] + rnd() * (side[1] - side[0]), ring: j % 5 < 2 ? RINGS[j % 3 ? 0 : 1] : 0, k: (j * 3) % 8 }); }
      for (let i = 0; i < n; i++) { const [x, z, a] = spots.shift() || [0, 0, 0]; list.push({ clip: i % 2 ? 'stand' : clip, phase: rnd(), speed: .10 + rnd() * .04 }); stand.push([x, z, a]); }
      const half = list.length + 1 >> 1, seated = list.map((_, i) => list[i < half ? i * 2 : (i - half) * 2 + 1]), c = await crowd(pack, name, seated, parent), dark = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.25, 1.25).rotateX(-1.571).translate(0, .05, 0), shade, list.length), o = new THREE.Object3D(); dark.frustumCulled = false; dark.renderOrder = 1; parent.add(dark);
      const slot = i => i % 2 ? (list.length + 1 >> 1) + (i >> 1) : i >> 1; /* every other person sits in the back half, which the light picture leaves out */ const at = (i, x, z, turn, s) => { i = slot(i); c.set(i, x, .02, z, turn, s); o.position.set(x, 0, z); o.scale.setScalar(s); o.updateMatrix(); dark.setMatrixAt(i, o.matrix); dark.instanceMatrix.needsUpdate = true; };
      stand.forEach(([x, z, a], i) => at(w + i, x, z, a, scale * (.96 + rnd() * .08)));
      const step = t => { dark.count = c.m.count = World.light ? list.length + 1 >> 1 : list.length; pace.forEach((q, i) => {
        const v = c.stride * q.s * q.sp * t; if (q.ring) { const r = q.ring + q.dir * q.off, a = q.p * TAU + q.dir * v / r; return at(i, Math.cos(a) * r, Math.sin(a) * r, Math.atan2(-Math.sin(a) * q.dir, Math.cos(a) * q.dir), q.s); }
        const A = 23, L = 32, h = q.off, loop = 2 * L + TAU * h, u = (q.p * loop + v) % loop; let x, y, d; // out along one side of the spoke, round the end, and back
        if (u < L) { x = A + u; y = h; d = 0; } else if (u < L + Math.PI * h) { const e = (u - L) / h; x = A + L + Math.sin(e) * h; y = Math.cos(e) * h; d = -e; } else if (u < 2 * L + Math.PI * h) { x = A + L - (u - L - Math.PI * h); y = -h; d = Math.PI; } else { const e = (u - 2 * L - Math.PI * h) / h; x = A - Math.sin(e) * h; y = -Math.cos(e) * h; d = Math.PI - e; }
        const g = World.SP(q.k), cs = Math.cos(g), sn = Math.sin(g), fx = Math.cos(d) * cs - Math.sin(d) * sn, fz = Math.cos(d) * sn + Math.sin(d) * cs; at(i, x * cs - y * sn, x * sn + y * cs, Math.atan2(fx, fz), q.s); }); };
      step(0); ticks.push(step);
    })).catch(() => { });
  }
  /* spots for people who have stopped to talk: two by two beside the lamps of the inner rings, and before the hall */
  function pairs(n, gap, off) { const out = []; for (let i = 0; i < n; i++) { const hall = i % 4 === 3, r = hall ? 0 : World.RINGS[i % 2] + (i % 3 ? off : -off), a = i * 2.399 + .3, x = hall ? -9 + rnd() * 18 : Math.cos(a) * r, z = hall ? 88 + rnd() * 3 : Math.sin(a) * r, t = rnd() * TAU; for (const s of [-1, 1]) out.push([x + Math.sin(t) * gap * s, z + Math.cos(t) * gap * s, t + (s > 0 ? Math.PI : 0) + (rnd() - .5) * .5]); } return out; }
  return { crowd, time, stroll, pairs };
})();

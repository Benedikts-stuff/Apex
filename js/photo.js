/* APEX — the photo point. A photographer's camera on a tripod stands outside a corner (track def `photo`); as you come through,
   it takes one picture of you from there: the same frame the game draws, from the tripod, with a long lens. The picture carries
   the corner, your speed and lean, and the game's name and address. The best one of a run (most lean) shows on the results
   screen, ready to download. No picture of a crash: a bike that is down, or goes down within a second, is not kept. */
(function () {
  'use strict';
  const AX = window.AX, THREE = window.THREE;
  const urlTxt = () => (AX.CONTACT && AX.CONTACT.site) || '';      // the game's address (CONTACT.site in js/game.js); empty: none printed
  const W = 1600, H = 900;
  let spot = null, cam = null, pending = null, best = null, lastIdx = -1, held = null;      // pending: kept for later use

  /* where the camera stands and where it fires, from the circuit that defines the photo point (the ridden one or its partner) */
  function spotFor(t) {
    const src = t.def.photo ? t : t.def.pair && AX.TRACKS[t.def.pair] && AX.TRACKS[t.def.pair].photo ? AX.trackOf(t.def.pair) : null;
    if (!src) return null;
    const P = src.def.photo, i0 = Math.round(P.fire / src.ds) % src.n, i1 = Math.round(P.stand / src.ds) % src.n, sd = P.side > 0 ? 1 : 0, sg = P.side > 0 ? 1 : -1;
    const off = src.bar[sd][i1] + P.back;
    const x = src.px[i1] + src.nx[i1] * sg * off, z = src.pz[i1] + src.nz[i1] * sg * off;
    const fx = src.px[i0], fz = src.pz[i0];
    const fire = src === t ? i0 : t.nearest(fx, fz, -1);
    return { x, z, fire, name: P.name, look: [src.px[i0], src.pz[i0]], yaw: Math.atan2(src.pz[i0] - z, src.px[i0] - x) };
  }

  /* the tripod and the camera on it (built with the world) */
  function place(world, t, surf) {
    spot = spotFor(t); best = null; pending = null; held = null; lastIdx = -1;
    if (!spot) return;
    spot.track = t.id;
    const { GeoBuilder, roundedBox, M } = AX.Models, gb = new GeoBuilder(), y = surf(spot.x, spot.z).y;
    spot.y = y;
    for (let k = 0; k < 3; k++) {     // three legs from the head down to the ground
      const a = k / 3 * Math.PI * 2 + 0.4, lg = new THREE.CylinderGeometry(0.014, 0.018, 1.42, 6);
      const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(Math.sin(a) * 0.32, 0, -Math.cos(a) * 0.32));
      m.setPosition(Math.cos(a) * 0.22, 0.66, Math.sin(a) * 0.22); gb.add(lg, m, 0x26282c);
    }
    gb.add(new THREE.CylinderGeometry(0.035, 0.04, 0.12, 8), M(0, 1.38, 0), 0x1c1d20);
    gb.add(roundedBox(0.15, 0.11, 0.08, 0.015, 2), M(0, 1.5, 0), 0x17181b);                     // body
    gb.add(roundedBox(0.5, 0.32, 0.38, 0.03, 2), M(-0.75, 0.16, 0.35), 0x3b3d42);                 // the photographer's case on the ground
    const lens = new THREE.CylinderGeometry(0.042, 0.048, 0.26, 12); lens.rotateZ(Math.PI / 2);
    gb.add(lens, M(0.19, 1.5, 0), 0x2a2c30);                                                       // a long lens
    gb.add(new THREE.CylinderGeometry(0.044, 0.044, 0.02, 12).rotateZ(Math.PI / 2), M(0.325, 1.5, 0), 0xd8d4ca);   // its white ring
    const mesh = new THREE.Mesh(gb.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.2 }));
    mesh.position.set(spot.x, y, spot.z); mesh.rotation.y = -spot.yaw; mesh.castShadow = true; mesh.receiveShadow = true; mesh.name = 'photoTripod';
    world.scene.add(mesh);
    cam = new THREE.PerspectiveCamera(17, W / H, 0.5, 4000);
  }

  /* every frame, before the picture is drawn: is the player at the shutter? Then this frame is drawn once more from the tripod */
  function frame(G, camera, post, renderer) {
    if (!spot || !G.player || G.state !== 'race' || spot.track !== G.track.id) return;      // (only on the track it was placed for)
    const p = G.player, i = p.idx, n = G.track.n;
    if (held && G.time - held.t > 1.0) { if (!held.crash && (!best || Math.abs(held.lean) > Math.abs(best.lean))) best = held; held = null; }
    if (held && p.crashed) held.crash = true;
    const was = lastIdx; lastIdx = i;
    if (was < 0 || p.crashed || p.speed < 6) return;
    const d0 = (spot.fire - was + n) % n, d1 = (spot.fire - i + n) % n;
    if (!(d0 > 0 && d0 < 40 && (d1 === 0 || d1 > n - 40))) return;       // crossed the firing line just now
    // aim at the bike, a little ahead of it, lens at eye height
    // over the grass, a little above the rider; the lens is chosen so the bike fills about a third of the frame whatever the distance
    cam.position.set(spot.x, spot.y + 2.1, spot.z);
    const tx = p.x + Math.cos(p.yaw) * 0.9, tz = p.z + Math.sin(p.yaw) * 0.9, dist = Math.hypot(tx - spot.x, tz - spot.z);
    cam.fov = AX.clamp(2 * Math.atan(3.4 / Math.max(dist, 1)) * 180 / Math.PI, 7, 34); cam.lookAt(tx, (p.y || 0) + 0.7, tz);
    const dc = renderer.domElement, ar = dc.width / dc.height; cam.aspect = ar; cam.updateProjectionMatrix();
    // riding in the helmet or chest cam the game hides your own torso and helmet (and the arms and legs the camera would look
    // through): the tripod sees all of you, so for its picture the whole rider is back, and hidden again for yours after it
    const v = G.vis && G.vis[0], rig = v && v.rider, pov = rig && rig.pov;
    if (pov) { rig.pov = false; rig.torso.visible = true; rig.helmet.visible = true; if (v.dash) v.dash.visible = false; AX.RiderBatch.flush(G.world.scene); }
    post.render(G.world.scene, cam);      // (this draws the frame's shadow map; the game's own picture right after reuses it: see game.js)
    const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
    const sw = Math.min(dc.width, dc.height * W / H), sh = sw * H / W;
    g.drawImage(dc, (dc.width - sw) / 2, (dc.height - sh) / 2, sw, sh, 0, 0, W, H);
    if (pov) { rig.pov = pov; rig.torso.visible = false; rig.helmet.visible = false; if (v.dash) v.dash.visible = true; AX.RiderBatch.flush(G.world.scene); }
    held = { t: G.time, canvas: c, lean: p.lean, kmh: Math.round(p.speed * 3.6), crash: false, bike: p.spec.name, track: G.track.name, corner: spot.name };
    return true;
  }

  /* the frame round the picture: a slim dark band at the bottom with the facts, the name and address on the right */
  function finish(s, de) {
    const g = s.canvas.getContext('2d'), bh = 74;
    const gr = g.createLinearGradient(0, H - bh - 50, 0, H); gr.addColorStop(0, 'rgba(12,12,16,0)'); gr.addColorStop(0.42, 'rgba(12,12,16,0.62)'); gr.addColorStop(1, 'rgba(12,12,16,0.82)');
    g.fillStyle = gr; g.fillRect(0, H - bh - 50, W, bh + 50);
    g.textBaseline = 'alphabetic'; g.fillStyle = '#f3efe6';
    const title = s.track + ' · ' + (s.corner[de ? 'de' : 'en'] || '');
    g.font = '600 30px "Inter", "Helvetica Neue", Arial, sans-serif'; g.fillText(title, 44, H - 36); const w1 = g.measureText(title).width;
    g.font = '500 24px "Inter", "Helvetica Neue", Arial, sans-serif'; g.fillStyle = 'rgba(243,239,230,0.82)';
    const facts = s.bike + '   ·   ' + s.kmh + ' km/h   ·   ' + Math.round(Math.abs(s.lean) * 180 / Math.PI) + '° ' + (de ? 'Schräglage' : 'lean');
    g.fillText(facts, 44 + w1 + 34, H - 37);
    g.textAlign = 'right'; g.font = '800 34px "Inter", "Helvetica Neue", Arial, sans-serif'; g.fillStyle = '#f3efe6'; g.fillText('APEX', W - 44, H - 52);
    g.font = '500 18px "Inter", "Helvetica Neue", Arial, sans-serif'; g.fillStyle = 'rgba(243,239,230,0.75)'; if (urlTxt()) g.fillText(urlTxt(), W - 44, H - 26);
    g.textAlign = 'left';
    s.done = true;
  }

  /* on the results screen: the picture and a download button (only when one was taken) */
  function show(box, lang) {
    let el = box.querySelector('.photo-card'); if (el) el.remove();
    if (held && !held.crash && (!best || Math.abs(held.lean) > Math.abs(best.lean))) best = held; held = null;
    if (!best) return;
    const de = lang !== 'en'; if (!best.done) finish(best, de);
    const url = best.canvas.toDataURL('image/jpeg', 0.92);
    el = document.createElement('div'); el.className = 'photo-card';
    el.innerHTML = '<img alt="" src="' + url + '"><a class="photo-dl" download="APEX_' + best.track.replace(/\s+/g, '_') + '_' + best.kmh + 'kmh.jpg" href="' + url + '">' + (de ? 'FOTO SPEICHERN' : 'SAVE PHOTO') + '</a>';
    const slot = box.querySelector('.photo-slot');      // the results screen keeps a place for it beside the medals and the leaderboard
    if (slot) { slot.appendChild(el); return; }
    const anchor = box.querySelector('.medals') || box.firstElementChild; anchor.parentNode.insertBefore(el, anchor.nextSibling);
  }
  function reset() { best = null; held = null; pending = null; lastIdx = -1; }

  AX.Photo = { place, frame, show, reset, get best() { return best; } };
})();

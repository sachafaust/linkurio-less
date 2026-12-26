// Help: shortcuts, what each control does, the connection, the switches, and the way back into the eight steps.
// The words and the picture come from ../help.js through main, as m.data.help: that file needs three.js, a panel may not.
export default {
  name: 'help', slot: 'dialog', title: 'Help', icon: 'KeyboardOutline', size: [46, 38], state: a => ({ tab: a?.tab || null }),
  layout(l, m) {
    const H = m.data.help; if (!H) { l.empty('Loading…', { busy: true }); return; } const c = H.helpContent({ kind: m.data.kind, prefs: m.S.prefs, status: m.S.status, wall: m.S.room === 'model' && m.G.doc.layout.name === 'wall' }), s = l.state; s.tab ||= c.open; l.tabs('tab', c.tabs, s.tab, id => { s.tab = id; });
    if (s.tab === 'controller' || s.tab === 'hand') {
      const map = [...c.mapOf(s.tab)].sort((p, q) => (p.hand === 'left' ? 0 : 1) - (q.hand === 'left' ? 0 : 1)), said = d => (d.on ? `${d.on}: ${d.label[0].toLowerCase() + d.label.slice(1)}` : d.label);
      l.footer(3.2, () => l.columns([1.5, 1], [q => q.segment('main', c.hand.options.map(o => ({ id: o.id, label: `${o.label} hand first` })), c.hand.value, id => c.hand.options.find(o => o.id === id).run), q => q.buttons(c.actions.map(a => ({ id: a.id, label: a.label, do: [a.run, { close: true }] })), { align: 'right' })]));
      const part = p => q => { const h = 10.5; q.draw(q.x, q.y, q.w, h, `${s.tab}|${p.hand}|${m.theme}`, (g, w, y) => H.drawInputMap(g, { x: 0, y: 0, w, h: y }, p, l.C)); q.y += h; if (s.tab === 'controller') q.heading(`${p.hand === 'left' ? 'Left' : 'Right'} controller`); for (const x of p.controls) row(q, x.name, [...x.does.map(said), ...(x.held ? [x.held] : [])]); };
      const row = (q, name, lines) => { q.put(name, q.x, q.y + 0.95, { weight: 600, size: 1.32, w: q.w, color: l.C.teal }); q.y += 1.9; for (const t of lines) q.text(t, { size: 1.18, lines: 4 }); q.gap(0.5); };
      l.scroll(s.tab + c.hand.value, b => { if (s.tab === 'controller') b.columns([1, 1], map.map(part), 1.4); else b.columns([1, 1.15], [part(map[0]), q => { q.heading('With one hand or both'); for (const [name, text] of c.moves) row(q, name, [text]); }], 1.4); }); return;
    }
    l.scroll(s.tab, b => {
      if (s.tab === 'shortcuts') { for (const r of c.shortcuts) b.row({ id: 'key/' + r.label, label: r.label, sub: `${r.controller}   |   ${r.hand}`, wrap: true, right: r.keys.join(' + ') }); return; }
      b.text(c.about, { lines: 8 }); for (const w of c.switches) b.switch(w.id, w.label, w.on, () => w.run); b.heading('Connection'); for (const r of c.status) b.pair(r.key, r.value, { lines: 3 });
    });
  },
};

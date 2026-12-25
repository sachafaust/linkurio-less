// Help: shortcuts, what each control does, the connection, the switches, and the way back into the eight steps.
// The words and the picture come from ../help.js through main, as m.data.help: that file needs three.js, a panel may not.
export default {
  name: 'help', slot: 'dialog', title: 'Help', icon: 'KeyboardOutline', size: [46, 38], state: a => ({ tab: a?.tab || null }),
  layout(l, m) {
    const H = m.data.help; if (!H) { l.empty('Loading…', { busy: true }); return; } const c = H.helpContent({ kind: m.data.kind, prefs: m.S.prefs, status: m.S.status }), s = l.state; s.tab ||= c.open; l.tabs('tab', c.tabs, s.tab, id => { s.tab = id; });
    if (s.tab === 'controller' || s.tab === 'hand') {
      const map = c.mapOf(s.tab), h = 22; l.draw(l.x, l.y, l.w, h, `${s.tab}|${c.hand.value}|${m.theme}`, (g, w, y) => H.drawInputMap(g, { x: 0, y: 0, w, h: y }, map, l.C)); l.y += h + 0.4;
      l.segment('main', c.hand.options.map(o => ({ id: o.id, label: `${o.label} is the main hand` })), c.hand.value, id => c.hand.options.find(o => o.id === id).run);
      l.buttons(c.actions.map(a => ({ id: a.id, label: a.label, tone: 'primary', do: [a.run, { close: true }] })), { align: 'right' }); return;
    }
    l.scroll(s.tab, b => {
      if (s.tab === 'shortcuts') { for (const r of c.shortcuts) b.row({ id: 'key/' + r.label, label: r.label, sub: `${r.controller}   |   ${r.hand}`, wrap: true, right: r.keys.join(' + ') }); return; }
      b.text(c.about, { lines: 8 }); for (const w of c.switches) b.switch(w.id, w.label, w.on, () => w.run); b.heading('Connection'); for (const r of c.status) b.pair(r.key, r.value, { lines: 3 });
    });
  },
};

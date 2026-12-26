export default {
  name: 'shockwave', label: 'Shockwave', icon: 'CircleMultipleOutline', line: 'Hit a node and see what it touches, one link at a time.',
  how: { controller: '', hand: '', mouse: '' },
  start(kit) { return { bar: () => ({ text: 'Shockwave' }) }; },
};

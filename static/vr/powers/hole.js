export default {
  name: 'hole', label: 'Black hole', icon: 'CrosshairsGps', line: 'Close your fist and all nodes of one kind come to you.',
  how: { controller: '', hand: '', mouse: '' },
  start(kit) { return { bar: () => ({ text: 'Black hole' }) }; },
};

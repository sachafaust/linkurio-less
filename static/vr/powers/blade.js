export default {
  name: 'blade', label: 'Light blade', icon: 'VectorPolyline', line: 'Cut links and see which nodes lose their way in.',
  how: { controller: '', hand: '', mouse: '' },
  start(kit) { return { bar: () => ({ text: 'Light blade' }) }; },
};

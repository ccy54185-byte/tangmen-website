// Choose before initializing visual effects. Missing hardware hints do not imply a slow device.
export const lite = matchMedia('(prefers-reduced-motion: reduce), (update: slow), (pointer: coarse), (max-width: 760px)').matches
  || navigator.connection?.saveData === true
  || navigator.hardwareConcurrency <= 4 || navigator.deviceMemory <= 4
  || !('IntersectionObserver' in window);

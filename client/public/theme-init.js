try {
  if (window.localStorage.getItem('theme') === 'dark') {
    document.documentElement.classList.add('dark');
  }
} catch {
  // Keep the default theme when browser storage is unavailable.
}

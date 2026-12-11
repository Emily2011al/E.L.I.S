/* E.L.I.S. sign-in screen wording. Emily can change this from the Admin page and download a new copy of this file. */
window.ELIS_CONFIG = {
  cheers: [
    "🏆 Best Project",
    "✨ Fun, smart and futuristic",
    "🚀 Big ideas start here",
    "💡 Creativity wins",
    "🤝 Teamwork makes the dream work",
    "🌟 You are going to love this",
    "🔧 Built by future engineers",
    "🎉 Great day to build something awesome",
    "💪 You've got this"
  ],
  words: [
    "Best Project", "Fun", "Awesome", "Creative", "Teamwork", "Brilliant", "Epic", "Genius",
    "Innovation", "Dream Big", "Amazing", "Future Engineers", "Super", "Smart", "Winner", "Inspiring"
  ]
};
/* what this browser actually shows: the file above, unless Emily saved changes on this computer */
window.ELIS_CONFIG_EFFECTIVE = function () {
  let o = {};
  try { o = JSON.parse(localStorage.getItem('elis.config') || '{}'); } catch (e) { /* ignore */ }
  return { cheers: o.cheers && o.cheers.length ? o.cheers : ELIS_CONFIG.cheers, words: o.words && o.words.length ? o.words : ELIS_CONFIG.words };
};

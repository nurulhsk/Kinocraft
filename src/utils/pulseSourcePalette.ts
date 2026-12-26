// Existing native subject palette, shared for exact source attribute binding.
export const COLOR_WORDS: Record<string, string> = {
  red: '#c84b54', blue: '#4379c8', green: '#4d9161', teal: '#398f91', purple: '#8c61b7',
  orange: '#da8946', yellow: '#d3a83c', pink: '#cf7299', gold: '#c7a05b', black: '#353d4d',
  লাল: '#c84b54', নীল: '#4379c8', সবুজ: '#4d9161', হলুদ: '#d3a83c', কমলা: '#da8946', বেগুনি: '#8c61b7', গোলাপি: '#cf7299', সোনালি: '#c7a05b', কালো: '#353d4d', সাদা: '#e7e9e6',
  लाल: '#c84b54', नीला: '#4379c8', नीली: '#4379c8', हरा: '#4d9161', हरी: '#4d9161', पीला: '#d3a83c', पीली: '#d3a83c', नारंगी: '#da8946', बैंगनी: '#8c61b7', गुलाबी: '#cf7299', सुनहरा: '#c7a05b', काला: '#353d4d', सफ़ेद: '#e7e9e6',
  laal: '#c84b54', neela: '#4379c8', hara: '#4d9161', peela: '#d3a83c', gulabi: '#cf7299',
  ফিরোজা: '#398f91', फ़िरोज़ी: '#398f91', // round 17: teal, the seventh BN/HI colour
  silver: '#a4b5bd', রুপালি: '#a4b5bd', रूपहला: '#a4b5bd', रुपहला: '#a4b5bd', // round 19: silver, the ninth colour
  brown: '#9a6a42', বাদামি: '#9a6a42', भूरा: '#9a6a42', भूरी: '#9a6a42', // round 20: brown, the tenth colour
  maroon: '#7e3542', মেরুন: '#7e3542', मैरून: '#7e3542', मरून: '#7e3542', // round 21: maroon, the eleventh colour
  olive: '#7d8c4f', জলপাই: '#7d8c4f', जैतूनी: '#7d8c4f', // round 22: olive, the twelfth colour
  lavender: '#a58fd0', ল্যাভেন্ডার: '#a58fd0', लैवेंडर: '#a58fd0', // round 23: lavender, the thirteenth colour
  mint: '#7fc8a9', মিন্ট: '#7fc8a9', मिंट: '#7fc8a9', // round 24: mint, the fourteenth colour
  peach: '#f2a56b', পীচ: '#f2a56b', पीच: '#f2a56b', // round 25: peach, the fifteenth colour
  coral: '#e86a5a', প্রবাল: '#e86a5a', मूंगा: '#e86a5a', // round 26: coral, the sixteenth colour
  turquoise: '#3aa6a0', 'ফিরোজা-সবুজ': '#3aa6a0', 'फ़िरोज़ी-हरा': '#3aa6a0', // round 27: turquoise, the seventeenth colour (hyphenated BN/HI, never bare teal)
  amber: '#e8a33d', অ্যাম্বার: '#e8a33d', एम्बर: '#e8a33d', // round 28: amber, the eighteenth colour (no collision: never এমবিরা/एम्बिरा mbira)
  magenta: '#c74b9b', ম্যাজেন্টা: '#c74b9b', मैजेंटा: '#c74b9b', // round 29: magenta, the nineteenth colour (no collision)
  indigo: '#4b5cc4', ইন্ডিগো: '#4b5cc4', इंडिगो: '#4b5cc4', // round 30: indigo, the twentieth colour (no collision)
  cyan: '#35b6c9', সায়ান: '#35b6c9', सियान: '#35b6c9', // round 31: cyan, the twenty-first colour (no collision)
  scarlet: '#d64541', স্কারলেট: '#d64541', स्कारलेट: '#d64541', // round 32: scarlet, the twenty-second colour (no collision)
};

// English white is an exact source modifier, not a new loosely matched legacy accent.
export const SOURCE_COLOR_WORDS:Record<string,string>={...COLOR_WORDS,white:'#e7e9e6'};

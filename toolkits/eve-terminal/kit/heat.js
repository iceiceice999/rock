// Copyright (c) 2026 Ben Gordon (Benji, @benjix). MIT license.
// cli-kit heat: thermal typing. Each letter takes a color from how fast you type, and cools back to normal. zsh only.
// The work is done by heat.zsh, which zsh loads. This file hands it over and says how to turn it on.
(function () {
  'use strict';
  const fs = undefined, path = require('path');
  const HOW = [
    'Thermal typing for zsh. Each letter takes a color from how fast you type, like a thermal camera:',
    'blue when slow, then purple, red, orange, and yellow when fast. It cools back to normal in about three seconds.',
    'Only the color changes. What you type, and what runs, stay the same.',
    '',
    'Turn it on in this window:   eval "$(cli-kit heat)"',
    'Keep it on:                  echo \'eval "$(cli-kit heat)"\' >> ~/.zshrc',
    'Turn it off:                 heat-off',
  ].join('\n');
  // the zsh code, as text
  function heat() { throw Error('Unavailable in Eve'); }
  async function main(args) { throw Error('Unavailable in Eve'); }
  module.exports = { heat, main };

})();

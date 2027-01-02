// Copyright (c) 2026 Ben Gordon (Benji, @benjix). MIT license.
// cli-kit typo: autocorrect for the command line, the way a phone does it. zsh only.
// The work is done by typo.zsh, which zsh loads. This file hands it over and says how to turn it on.
(function () {
  'use strict';
  const fs = undefined, path = require('path');
  const HOW = [
    'Autocorrect for zsh. A bubble shows the fix above a mistyped word, and space takes it.',
    'Backspace right after puts back what you typed. Enter never changes the line.',
    '',
    'Turn it on in this window:   eval "$(cli-kit typo)"',
    'Keep it on:                  echo \'eval "$(cli-kit typo)"\' >> ~/.zshrc',
    'Turn it off:                 typo-off',
  ].join('\n');
  // the zsh code, as text
  function typo() { throw Error('Unavailable in Eve'); }
  async function main(args) { throw Error('Unavailable in Eve'); }
  module.exports = { typo, main };

})();

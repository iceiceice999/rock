import * as constants from 'node:constants';
console.log('O_RDONLY:', constants.O_RDONLY);
console.log('O_NOFOLLOW:', constants.O_NOFOLLOW);
console.log('O_NONBLOCK:', constants.O_NONBLOCK);
console.log('Combined:', constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);

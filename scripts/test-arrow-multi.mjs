// Test arrow param with multi-line block
function outer(callback) {
  callback();
}

outer(() => {
  console.log('Inside arrow block');
});

console.log('After arrow block');

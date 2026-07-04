const { io } = require('socket.io-client');

const socket = io('http://localhost:3000');
const sessionId = '8c210102-fce3-45f9-b027-b668dc3ea771';
socket.on('PLAY', (data) => {
  console.log('RECEBEU PLAY:');
  console.log(JSON.stringify(data, null, 2));
});
socket.on('connect', () => {
  console.log('conectado');

  socket.emit('PLAY', {
    sessionId,
    time: 0,
  });
});
socket.on('connect_error', (err) => {
  console.log('erro:', err.message);
});

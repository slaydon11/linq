import localtunnel from 'localtunnel';

const port = Number(process.env.PORT || 3000);

const tunnel = await localtunnel({ port });

console.log('');
console.log('localtunnel public URL:', tunnel.url);
console.log('');
console.log('Linq webhook URL (paste into Linq dashboard):');
console.log(`  ${tunnel.url}/webhook`);
console.log('');
console.log('Optional: set PUBLIC_BASE_URL in .env to:');
console.log(`  ${tunnel.url}`);
console.log('');
console.log('Press Ctrl+C to stop the tunnel (your dev server keeps running separately).');

tunnel.on('close', () => {
  process.exit(0);
});

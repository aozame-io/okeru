import { okeru } from '@okeru/pwa/sveltekit';
import node from '@sveltejs/adapter-node';
import fixed from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';

const adapter = process.env.SERVER
  ? okeru(node(), { visited: ['/'] })
  : fixed({ fallback: '200.html' });
export default { plugins: [sveltekit({ adapter })] };

import node from '@sveltejs/adapter-node';
import fixed from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { okeru } from 'okeru/sveltekit';

const adapter = process.env.SERVER
  ? okeru(node(), { offline: 'offline.html', visited: ['/'] })
  : fixed({ fallback: '200.html' });
export default { plugins: [sveltekit({ adapter })] };

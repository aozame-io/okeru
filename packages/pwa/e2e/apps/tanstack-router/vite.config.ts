import { okeru } from '@okeru/pwa/vite';
import { tanstackRouter } from '@tanstack/router-plugin/vite';
import react from '@vitejs/plugin-react';

export default {
  plugins: [tanstackRouter({ target: 'react', autoCodeSplitting: true }), react(), okeru()],
};

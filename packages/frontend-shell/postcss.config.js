import tailwindcss from 'tailwindcss';
import autoprefixer from 'autoprefixer';
import { tiersPlugin } from './cssTiers.mjs';

export default {
  plugins: [
    tailwindcss(),
    autoprefixer(),
    // Last: puts every rule of every sheet in its tier layer (cssTiers.mjs), the same layers as the module sheets of `app-core-cli package`.
    tiersPlugin(),
  ],
};

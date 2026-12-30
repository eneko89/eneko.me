import terser from '@rollup/plugin-terser';

export default {
  input: 'assets/js/scripts.js',
  output: {
    file: 'dist/js/scripts.min.js',
    format: 'es'
  },
  plugins: [terser()]
};

import '@fontsource-variable/bricolage-grotesque';
import '@fontsource-variable/manrope';
import './styles.css';
import { App } from './app';

const root = document.getElementById('app');
if (!root) {
  throw new Error('The #app element is missing from index.html.');
}

new App(root);

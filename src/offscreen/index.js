import {COMMANDS} from '@/js/port';
import {isCssDarkScheme} from '@/js/util';

Object.assign(COMMANDS, {
  isDark: isCssDarkScheme,
  createObjectURL: URL.createObjectURL,
  revokeObjectURL: URL.revokeObjectURL,
});

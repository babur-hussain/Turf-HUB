/**
 * Suppresses benign AWS SDK v3 NodeVersionSupportWarning when running on Node < 22.
 */
const originalEmitWarning = process.emitWarning;
process.emitWarning = (warning: any, ...args: any[]) => {
  if (typeof warning === 'string' && (warning.includes('NodeVersionSupportWarning') || warning.includes('first week of January 2027'))) {
    return;
  }
  if (
    args[0] === 'NodeVersionSupportWarning' ||
    (typeof args[0] === 'object' && args[0]?.type === 'NodeVersionSupportWarning')
  ) {
    return;
  }
  if (typeof warning === 'object' && (warning?.name === 'NodeVersionSupportWarning' || warning?.type === 'NodeVersionSupportWarning')) {
    return;
  }
  return (originalEmitWarning as any).call(process, warning, ...args);
};

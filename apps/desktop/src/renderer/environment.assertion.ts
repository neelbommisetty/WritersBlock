type NodeGlobalsAreAbsent = typeof globalThis extends { process: unknown } ? false : true;

export const nodeGlobalsAreAbsent: NodeGlobalsAreAbsent = true;

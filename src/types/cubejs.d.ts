declare module 'cubejs' {
  export default class Cube {
    cp: number[];
    co: number[];
    ep: number[];
    eo: number[];
    center: number[];
    constructor();
    move(algorithm: string): this;
    upright(): string;
    solve(maxDepth?: number): string;
    asString(): string;
    clone(): Cube;

    static initSolver(): void;
    static random(): Cube;
    static fromString(str: string): Cube;
  }
}

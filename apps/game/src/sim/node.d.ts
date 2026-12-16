// The two Node functions sim/run.ts uses: the workspace has no @types/node (rule C4: no new dependency).
declare module 'node:fs' {
    export function mkdirSync(path: string, options?: { recursive?: boolean }): void
    export function writeFileSync(path: string, data: string): void
    export function readFileSync(path: string, encoding?: 'utf8'): string
}

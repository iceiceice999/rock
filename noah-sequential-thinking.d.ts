declare module '@modelcontextprotocol/server-sequential-thinking/dist/lib.js' {
  export class SequentialThinkingServer {
    processThought(input: {
      thought: string;
      thoughtNumber: number;
      totalThoughts: number;
      nextThoughtNeeded: boolean;
    }): { content: { text: string }[]; isError?: boolean };
  }
}

import { VFSCommands } from "../vfs/commands";
import { parsePipeline } from "./commandParser";
import { NPMService } from "../services/npm";
import { DockerEngine } from "./Docker";
import { processManager } from "./ProcessManager";
import { NodeRuntime } from "./NodeRuntime";
import { commandExecutor, CommandContext } from "./CommandExecutor";
import { ErrorDoctor } from "./ErrorDoctor";

export class Shell {
  vfs: VFSCommands;
  env: Record<string, string>;
  isReady: boolean = false;
  private npmService: NPMService;
  private docker: DockerEngine;
  private nodeRuntime: NodeRuntime;

  constructor() {
    this.vfs = new VFSCommands();
    this.npmService = new NPMService(this.vfs);
    this.docker = new DockerEngine();
    this.nodeRuntime = new NodeRuntime(this.vfs);
    this.env = {
      USER: "user",
      HOME: "/home/user",
    };
  }

  async init() {
    await this.vfs.init();
    this.isReady = true;
  }

  async execute(commandLine: string): Promise<string> {
    if (!this.isReady) await this.init();
    
    // Check for background execution (&)
    const isBackground = commandLine.trim().endsWith('&');
    let cleanCommandLine = isBackground ? commandLine.replace(/&$/, '').trim() : commandLine;

    // Variable Substitution
    cleanCommandLine = this.substituteVariables(cleanCommandLine);

    const pipeline = parsePipeline(cleanCommandLine);
    let lastOutput = "";

    // If background, spawn process and return immediately
    if (isBackground) {
      const cmdName = pipeline[0]?.args[0] || "unknown";
      const proc = processManager.spawn(this.env.USER, cmdName, true);
      return `[1] ${proc.pid}`;
    }

    const context: CommandContext = {
      vfs: this.vfs,
      env: this.env,
      npmService: this.npmService,
      docker: this.docker,
      nodeRuntime: this.nodeRuntime,
      shell: this,
    };

    for (let i = 0; i < pipeline.length; i++) {
      const segment = pipeline[i];
      const { args, redirectTarget, append } = segment;
      
      if (args.length === 0) continue;

      const cmd = args[0];
      let output = "";

      try {
        output = await commandExecutor.execute(cmd, args, lastOutput, context);

        // Handle redirection
        if (redirectTarget) {
          if (append) {
            await this.vfs.appendFile(redirectTarget, output + "\n");
          } else {
            await this.vfs.writeFile(redirectTarget, output + "\n");
          }
          lastOutput = "";
        } else {
          lastOutput = output;
        }
      } catch (e: any) {
        // Smart Error Explainer via ErrorDoctor
        const diagnosis = ErrorDoctor.diagnose(cmd, args, e.message);
        
        let output = `\x1b[31m${cmd}: ${e.message}\x1b[0m`; // Red error message
        
        if (diagnosis) {
          output += `\n\n\x1b[1;33m🩺 Error Doctor:\x1b[0m\n`; // Yellow bold header
          output += `\x1b[33m${diagnosis.explanation}\x1b[0m\n`; // Yellow explanation
          
          if (diagnosis.suggestion) {
             output += `\x1b[36m💡 Tip: ${diagnosis.suggestion}\x1b[0m`; // Cyan tip
          }
          
          if (diagnosis.fixCommand) {
             // Maybe add a clickable link or just text for now
             // output += `\n\x1b[90mTry: ${diagnosis.fixCommand}\x1b[0m`;
          }
        }
        
        return output;
      }
    }

    return lastOutput;
  }

  substituteVariables(commandLine: string): string {
    let result = '';
    let inSingleQuote = false;
    let inDoubleQuote = false;
    
    for (let i = 0; i < commandLine.length; i++) {
      const char = commandLine[i];
      
      if (char === "'" && !inDoubleQuote) {
        inSingleQuote = !inSingleQuote;
        result += char;
        continue;
      }
      
      if (char === '"' && !inSingleQuote) {
        inDoubleQuote = !inDoubleQuote;
        result += char;
        continue;
      }
      
      if (char === '$' && !inSingleQuote) {
        // Look ahead for variable name
        let varName = '';
        let j = i + 1;
        // Variable name can contain letters, numbers, underscores
        while (j < commandLine.length && /[A-Za-z0-9_]/.test(commandLine[j])) {
          varName += commandLine[j];
          j++;
        }
        
        if (varName.length > 0) {
          const val = this.env[varName] || '';
          result += val;
          i = j - 1; // Advance main loop
        } else {
          result += char;
        }
      } else {
        result += char;
      }
    }
    return result;
  }

  async getPrompt(): Promise<string> {
    if (!this.isReady) await this.init();
    const cwd = await this.vfs.pwd();
    const displayCwd = cwd.replace(this.env.HOME, "~");
    return `\x1b[1;32m➜\x1b[0m \x1b[1;34m${displayCwd}\x1b[0m $ `;
  }
}

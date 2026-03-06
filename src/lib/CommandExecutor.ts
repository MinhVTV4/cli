import { VFSCommands } from "../vfs/commands";
import { gitService } from "../vfs/git";
import { NPMService } from "../services/npm";
import { network } from "./Network";
import { DockerEngine } from "./Docker";
import { processManager } from "./ProcessManager";
import { NodeRuntime } from "./NodeRuntime";

export interface CommandContext {
  vfs: VFSCommands;
  env: Record<string, string>;
  npmService: NPMService;
  docker: DockerEngine;
  nodeRuntime: NodeRuntime;
  shell: any; // Circular dependency workaround
}

export type CommandHandler = (args: string[], stdin: string, context: CommandContext) => Promise<string>;

export class CommandExecutor {
  private handlers: Map<string, CommandHandler> = new Map();

  constructor() {
    this.registerBuiltins();
  }

  register(name: string, handler: CommandHandler) {
    this.handlers.set(name, handler);
  }

  async execute(cmd: string, args: string[], stdin: string, context: CommandContext): Promise<string> {
    const handler = this.handlers.get(cmd);
    if (!handler) throw new Error(`command not found: ${cmd}`);
    return await handler(args, stdin, context);
  }

  private registerBuiltins() {
    // File System
    this.register('ls', async (args, stdin, { vfs }) => {
      const lsFlags = args.filter(a => a.startsWith('-'));
      const lsPath = args.find(a => !a.startsWith('-') && a !== 'ls') || '.';
      const items = await vfs.ls(lsPath, lsFlags);
      return items.join("\n");
    });

    this.register('cd', async (args, stdin, { vfs, env }) => {
      await vfs.cd(args[1] || env.HOME);
      return "";
    });

    this.register('pwd', async (args, stdin, { vfs }) => {
      return await vfs.pwd();
    });

    this.register('mkdir', async (args, stdin, { vfs }) => {
      if (!args[1]) throw new Error("missing operand");
      await vfs.mkdir(args[1]);
      return "";
    });

    this.register('touch', async (args, stdin, { vfs }) => {
      if (!args[1]) throw new Error("missing operand");
      await vfs.touch(args[1]);
      return "";
    });

    this.register('rm', async (args, stdin, { vfs }) => {
      if (!args[1]) throw new Error("missing operand");
      await vfs.rm(args[1]);
      return "";
    });

    this.register('cp', async (args, stdin, { vfs }) => {
      if (!args[1] || !args[2]) throw new Error("missing file operand");
      await vfs.cp(args[1], args[2]);
      return "";
    });

    this.register('mv', async (args, stdin, { vfs }) => {
      if (!args[1] || !args[2]) throw new Error("missing file operand");
      await vfs.mv(args[1], args[2]);
      return "";
    });
    
    this.register('ln', async (args, stdin, { vfs }) => {
      const symbolic = args.includes('-s');
      const target = args.find(a => a !== '-s' && a !== 'ln');
      const linkName = args.find(a => a !== '-s' && a !== 'ln' && a !== target);
      
      if (!target || !linkName) throw new Error("ln: missing file operand");
      await vfs.ln(target, linkName, symbolic);
      return "";
    });

    this.register('chmod', async (args, stdin, { vfs }) => {
      if (!args[1] || !args[2]) throw new Error("missing operand");
      await vfs.chmod(args[1], args[2]);
      return "";
    });

    // IO
    this.register('cat', async (args, stdin, { vfs }) => {
      if (args[1]) {
        return await vfs.cat(args[1]);
      } else if (stdin) {
        return stdin;
      } else {
        return "";
      }
    });

    this.register('echo', async (args, stdin) => {
      return args.slice(1).join(" ");
    });

    this.register('grep', async (args, stdin, { vfs }) => {
      const pattern = args[1];
      if (!pattern) throw new Error("missing pattern");
      const file = args[2];
      return await vfs.grep(pattern, file, stdin);
    });

    this.register('wc', async (args, stdin, { vfs }) => {
      let contentToProcess = "";
      let filePath = args[1];
      if (args[1] && args[1].startsWith('-')) {
         filePath = args.find(a => !a.startsWith('-') && a !== 'wc');
      }

      if (filePath) {
         contentToProcess = await vfs.cat(filePath);
      } else if (stdin) {
         contentToProcess = stdin;
      }

      if (contentToProcess) {
         const lines = contentToProcess.split('\n').length;
         const words = contentToProcess.trim().split(/\s+/).length;
         const bytes = contentToProcess.length;
         return `      ${lines}       ${words}       ${bytes}`;
      }
      return "";
    });

    this.register('head', async (args, stdin, { vfs }) => {
       let count = 10;
       let filePath = undefined;
       
       for (let k = 1; k < args.length; k++) {
         if (args[k] === '-n' && args[k+1]) {
           count = parseInt(args[k+1]);
           k++;
         } else if (args[k].startsWith('-') && !isNaN(parseInt(args[k].substring(1)))) {
           count = parseInt(args[k].substring(1));
         } else {
           filePath = args[k];
         }
       }

       let contentToProcess = "";
       if (filePath) {
         contentToProcess = await vfs.cat(filePath);
       } else {
         contentToProcess = stdin;
       }

       const lines = contentToProcess.split('\n');
       return lines.slice(0, count).join('\n');
    });

    this.register('tail', async (args, stdin, { vfs }) => {
       let count = 10;
       let filePath = undefined;
       
       for (let k = 1; k < args.length; k++) {
         if (args[k] === '-n' && args[k+1]) {
           count = parseInt(args[k+1]);
           k++;
         } else if (args[k].startsWith('-') && !isNaN(parseInt(args[k].substring(1)))) {
           count = parseInt(args[k].substring(1));
         } else {
           filePath = args[k];
         }
       }

       let contentToProcess = "";
       if (filePath) {
         contentToProcess = await vfs.cat(filePath);
       } else {
         contentToProcess = stdin;
       }

       const lines = contentToProcess.split('\n');
       return lines.slice(-count).join('\n');
    });

    this.register('sort', async (args, stdin, { vfs }) => {
       let filePath = args[1];
       let reverse = false;
       if (args.includes('-r')) {
         reverse = true;
         filePath = args.find(a => a !== '-r' && a !== 'sort');
       }

       let contentToProcess = "";
       if (filePath) {
         contentToProcess = await vfs.cat(filePath);
       } else {
         contentToProcess = stdin;
       }

       const lines = contentToProcess.split('\n');
       lines.sort();
       if (reverse) lines.reverse();
       return lines.join('\n');
    });

    this.register('uniq', async (args, stdin, { vfs }) => {
       let filePath = args[1];
       let contentToProcess = "";
       if (filePath) {
         contentToProcess = await vfs.cat(filePath);
       } else {
         contentToProcess = stdin;
       }

       const lines = contentToProcess.split('\n');
       const uniqueLines: string[] = [];
       if (lines.length > 0) {
         uniqueLines.push(lines[0]);
         for (let k = 1; k < lines.length; k++) {
           if (lines[k] !== lines[k-1]) {
             uniqueLines.push(lines[k]);
           }
         }
       }
       return uniqueLines.join('\n');
    });

    this.register('find', async (args, stdin, { vfs }) => {
      let startPath = args[1] || '.';
      let namePattern = undefined;
      if (args[1] === '-name' && args[2]) {
         startPath = '.';
         namePattern = args[2];
      } else if (args[2] === '-name' && args[3]) {
         namePattern = args[3];
      }
      const results = await vfs.find(startPath, namePattern);
      return results.join('\n');
    });

    // System
    this.register('whoami', async (args, stdin, { env }) => {
      return env.USER;
    });

    this.register('export', async (args, stdin, { env }) => {
      if (!args[1]) return ""; // Should list exported vars, but for now do nothing
      // Handle export VAR=VALUE
      const parts = args[1].split('=');
      if (parts.length === 2) {
        env[parts[0]] = parts[1].replace(/^['"]|['"]$/g, ""); // Strip quotes
      }
      return "";
    });

    this.register('env', async (args, stdin, { env }) => {
      return Object.entries(env).map(([k, v]) => `${k}=${v}`).join('\n');
    });

    this.register('printenv', async (args, stdin, { env }) => {
      if (args[1]) {
        return env[args[1]] || "";
      }
      return Object.entries(env).map(([k, v]) => `${k}=${v}`).join('\n');
    });

    this.register('history', async () => {
      return "History is available by pressing Up/Down arrows.";
    });

    this.register('help', async () => {
      return "Available commands: ls, cd, pwd, mkdir, touch, rm, cp, mv, ln, cat, echo, grep, find, chmod, whoami, sudo, git, clear, help, curl, nano, npm, node, docker, ps, kill, top, wc, head, tail, sort, uniq, export, env, printenv\nRedirection: > (write), >> (append)\nPipes: | (chain commands)\nBackground: & (run in background)";
    });

    this.register('sudo', async (args, stdin, context) => {
       if (!args[1]) {
         return "usage: sudo command...";
       } else {
         // Recursively execute
         // We need to reconstruct the command line from args
         // But here we have args array.
         // We can call execute with the sub command name
         const subCmdName = args[1];
         const subArgs = args.slice(1);
         return await this.execute(subCmdName, subArgs, stdin, context);
       }
    });

    // Services
    this.register('npm', async (args, stdin, { npmService }) => {
      return await npmService.handle(args.slice(1));
    });

    this.register('git', async (args, stdin, { vfs }) => {
      if (!args[1]) {
        return "usage: git <command> [<args>]";
      }
      const subCmd = args[1];
      const cwd = vfs.cwdId;
      
      if (subCmd === 'init') return await gitService.init(cwd);
      if (subCmd === 'status') return await gitService.status(cwd);
      if (subCmd === 'add') {
        if (!args[2]) throw new Error("nothing specified, nothing added");
        return await gitService.add(cwd, args[2]);
      }
      if (subCmd === 'commit') {
        const msgIndex = args.indexOf('-m');
        if (msgIndex === -1 || !args[msgIndex + 1]) throw new Error("commit message required (-m)");
        const msg = args[msgIndex + 1];
        return await gitService.commit(cwd, msg);
      }
      if (subCmd === 'log') return await gitService.log(cwd);
      if (subCmd === 'diff') return await gitService.diff(cwd);
      if (subCmd === 'branch') {
         if (args[2]) return await gitService.createBranch(cwd, args[2]);
         return await gitService.listBranches(cwd);
      }
      if (subCmd === 'checkout') {
         if (!args[2]) throw new Error("missing argument: must specify branch to checkout");
         return await gitService.checkout(cwd, args[2]);
      }
      if (subCmd === 'merge') {
         if (!args[2]) throw new Error("missing argument: must specify branch to merge");
         return await gitService.merge(cwd, args[2]);
      }
      if (subCmd === 'remote') return await gitService.remote(cwd, args[2], args[3], args[4]);
      if (subCmd === 'push') {
         const remote = args[2] || 'origin';
         const branch = args[3] || 'main';
         return await gitService.push(cwd, remote, branch);
      }
      if (subCmd === 'clone') {
         if (!args[2]) throw new Error("missing argument: must specify url to clone");
         return await gitService.clone(cwd, args[2]);
      }
      return `git: '${subCmd}' is not a git command. See 'git --help'.`;
    });

    this.register('curl', async (args, stdin) => {
      let method = "GET";
      let data = undefined;
      let headers: Record<string, string> = {};
      let url = "";
      let showHeadersOnly = false;

      for (let j = 1; j < args.length; j++) {
        const arg = args[j];
        if (arg === "-X" || arg === "--request") {
          method = args[++j];
        } else if (arg === "-d" || arg === "--data") {
          data = args[++j];
          method = "POST";
        } else if (arg === "-H" || arg === "--header") {
          const headerLine = args[++j];
          const [key, value] = headerLine.split(":").map(s => s.trim());
          if (key && value) headers[key] = value;
        } else if (arg === "-I" || arg === "--head") {
          showHeadersOnly = true;
          method = "HEAD";
        } else if (!arg.startsWith("-")) {
          url = arg;
        }
      }

      if (!url) throw new Error("curl: try 'curl --help' for more information");

      try {
        const response = await network.fetch(url, { method, headers, body: data });
        
        if (showHeadersOnly) {
          let headerOutput = `HTTP/1.1 ${response.status} ${response.statusText}\n`;
          for (const [k, v] of Object.entries(response.headers)) {
            headerOutput += `${k}: ${v}\n`;
          }
          return headerOutput;
        } else {
          if (typeof response.body === 'object') {
            return JSON.stringify(response.body, null, 2);
          } else {
            return String(response.body);
          }
        }
      } catch (e: any) {
        throw new Error(`curl: (6) Could not resolve host: ${url}`);
      }
    });

    this.register('docker', async (args, stdin, { docker }) => {
      if (!args[1]) {
        return `
Usage:  docker [OPTIONS] COMMAND

A self-sufficient runtime for containers

Management Commands:
  container   Manage containers
  image       Manage images

Commands:
  run         Run a command in a new container
  ps          List containers
  images      List images
  stop        Stop one or more running containers
  rm          Remove one or more containers
  rmi         Remove one or more images
  pull        Pull an image or a repository from a registry
`;
      }
      const subCmd = args[1];
      if (subCmd === 'run') {
        let detached = false;
        let name = undefined;
        let imageIndex = 2;
        
        for (let k = 2; k < args.length; k++) {
          if (args[k] === '-d') {
            detached = true;
            imageIndex = k + 1;
          } else if (args[k] === '--name') {
            name = args[k+1];
            imageIndex = k + 2;
          } else if (!args[k].startsWith('-')) {
            imageIndex = k;
            break;
          }
        }

        const image = args[imageIndex];
        if (!image) throw new Error("docker run requires at least 1 argument.");
        
        const runArgs = args.slice(imageIndex + 1);
        return await docker.run(image, runArgs, { detached, name });
      }
      if (subCmd === 'ps') {
        const all = args.includes('-a');
        return docker.listContainers(all);
      }
      if (subCmd === 'images') return docker.listImages();
      if (subCmd === 'stop') {
        if (!args[2]) throw new Error("docker stop requires at least 1 argument.");
        return docker.stop(args[2]);
      }
      if (subCmd === 'rm') {
        if (!args[2]) throw new Error("docker rm requires at least 1 argument.");
        return docker.rm(args[2]);
      }
      if (subCmd === 'rmi') {
        if (!args[2]) throw new Error("docker rmi requires at least 1 argument.");
        return docker.rmi(args[2]);
      }
      if (subCmd === 'pull') {
        if (!args[2]) throw new Error("docker pull requires at least 1 argument.");
        return await docker.pull(args[2]);
      }
      return `docker: '${subCmd}' is not a docker command. See 'docker --help'.`;
    });

    this.register('ps', async (args, stdin) => {
      const processes = processManager.list();
      const psHeader = "PID   USER     %CPU %MEM TIME  COMMAND";
      const psRows = processes.map(p => {
        return `${p.pid.toString().padEnd(5)} ${p.user.padEnd(8)} ${p.cpu.toFixed(1).padEnd(4)} ${p.mem.toFixed(1).padEnd(4)} ${p.time.padEnd(5)} ${p.command}`;
      });
      return [psHeader, ...psRows].join('\n');
    });

    this.register('kill', async (args, stdin) => {
      if (!args[1]) throw new Error("kill: usage: kill <pid>");
      const pid = parseInt(args[1]);
      if (isNaN(pid)) throw new Error(`kill: illegal pid: ${args[1]}`);
      const success = processManager.kill(pid);
      if (!success) throw new Error(`kill: (${pid}) - No such process`);
      return "";
    });

    this.register('top', async () => {
      return "__TOP_MODE__";
    });

    this.register('node', async (args, stdin, { nodeRuntime, env, vfs }) => {
      if (args.length === 1) {
        return "Welcome to Node.js v18.0.0.\nType \".help\" for more information.\n(REPL not fully supported yet, use 'node <file>')";
      } else if (args[1] === '-v' || args[1] === '--version') {
        return "v18.0.0";
      } else if (args[1] === '-e' || args[1] === '--eval') {
        const code = args.slice(2).join(" ").replace(/^['"]|['"]$/g, "");
        return await nodeRuntime.evaluate(code, env);
      } else {
        const file = args[1];
        try {
          const content = await vfs.cat(file);
          return await nodeRuntime.evaluate(content, env);
        } catch (e) {
          throw new Error(`Cannot find module '${file}'`);
        }
      }
    });
  }
}

export const commandExecutor = new CommandExecutor();

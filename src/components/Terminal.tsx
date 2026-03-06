import React, { useEffect, useRef, useState, useCallback } from "react";
import { db } from '../vfs/persistence';
import { Terminal as XTerm } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { WebLinksAddon } from "@xterm/addon-web-links";
import { SearchAddon } from "@xterm/addon-search";
import { Unicode11Addon } from "@xterm/addon-unicode11";
import { WebglAddon } from "@xterm/addon-webgl";
import "@xterm/xterm/css/xterm.css";
import { Shell } from "../lib/Shell";
import { getDynamicSuggestions } from "../lib/CommandSuggestions";
import fuzzysort from "fuzzysort";
import { NanoEditor } from "./NanoEditor";
import { TopMonitor } from "./TopMonitor";
import {
  Terminal as TerminalIcon,
  Sparkles,
  History,
  Command,
  Lightbulb,
} from "lucide-react";

type Suggestion = {
  text: string;
  description?: string;
  source: "history" | "ai" | "command" | "hint";
  score?: number;
};

const AVAILABLE_COMMANDS = [
  "ls",
  "cd",
  "pwd",
  "mkdir",
  "touch",
  "rm",
  "cat",
  "echo",
  "whoami",
  "clear",
  "help",
  "git",
  "branch",
  "checkout",
  "merge",
  "remote",
  "push",
  "clone",
  "find",
  "grep",
  "chmod",
  "sudo",
  "history",
  "diff",
  "nano",
  "npm",
  "node",
  "curl",
  "docker",
  "ps",
  "kill",
  "top"
];

export function TerminalComponent({ 
  onCommandExecuted,
  onCommandParsed,
  currentTask,
  onShellReady
}: { 
  onCommandExecuted?: () => void;
  onCommandParsed?: (cmd: string, vfs: any) => void;
  currentTask?: { commandHint: string; description: string };
  onShellReady?: (shell: Shell) => void;
}) {
  const terminalRef = useRef<HTMLDivElement>(null);
  const xtermRef = useRef<XTerm | null>(null);
  const fitAddonRef = useRef<FitAddon | null>(null);
  const shellRef = useRef<Shell>(new Shell());

  useEffect(() => {
    if (onShellReady && shellRef.current) {
      onShellReady(shellRef.current);
    }
  }, [onShellReady]);

  const [input, setInput] = useState("");
  const [cursorPos, setCursorPos] = useState({ x: 0, y: 0, cellHeight: 0, terminalHeight: 0, isAtEnd: true });
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [history, setHistory] = useState<string[]>([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const [showSuggestions, setShowSuggestions] = useState(false);
  
  // Nano Editor State
  const [isNanoOpen, setIsNanoOpen] = useState(false);
  const [nanoFile, setNanoFile] = useState("");
  const [nanoContent, setNanoContent] = useState("");
  const [isTopOpen, setIsTopOpen] = useState(false);
  
  // Advanced Line Editing Refs
  const currentLineRef = useRef("");
  const cursorIndexRef = useRef(0); // Position within the current line

  // Load history from DB
  useEffect(() => {
    db.table('history').orderBy('timestamp').toArray().then(items => {
      setHistory(items.map(i => i.command));
    });
  }, []);

  // Debounced suggestions
  const suggestionTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const updateSuggestions = useCallback(
    async (currentInput: string) => {
      if (!currentInput.trim()) {
        setShowSuggestions(false);
        return;
      }

      // Debounce slightly to avoid flickering on fast typing
      if (suggestionTimeoutRef.current) clearTimeout(suggestionTimeoutRef.current);
      
      suggestionTimeoutRef.current = setTimeout(async () => {
        setShowSuggestions(true);
        setSelectedIndex(0);

        const suggestions: Suggestion[] = [];

        // 0. Current Task Hint (Highest Priority)
        if (currentTask && currentTask.commandHint) {
          const hint = currentTask.commandHint;
          if (hint.startsWith(currentInput) || hint.includes(currentInput)) {
             suggestions.push({
               text: hint,
               description: "Hint",
               source: "hint",
               score: 1000
             });
          }
        }

        // 1. Dynamic Suggestions (Path, Git, NPM, Commands)
        const dynamicSugs = await getDynamicSuggestions(currentInput, shellRef.current.vfs);
        const dynamicMatches = dynamicSugs.map(s => ({
          text: s.value,
          description: s.description,
          source: "command" as const,
          score: 800
        }));

        // 2. Fuzzy match history
        const historyMatches = fuzzysort
          .go(currentInput, history, { limit: 3 })
          .map((r) => ({
            text: r.target,
            description: "History",
            source: "history" as const,
            score: r.score,
          }));

        let combined = [...suggestions, ...dynamicMatches, ...historyMatches].sort(
          (a, b) => (b.score || 0) - (a.score || 0),
        );

        // Deduplicate
        const seen = new Set<string>();
        combined = combined.filter((s) => {
          if (seen.has(s.text)) return false;
          seen.add(s.text);
          return true;
        });

        setSuggestions(combined.slice(0, 7));
      }, 50); // 50ms debounce
    },
    [history, currentTask],
  );

  useEffect(() => {
    if (!terminalRef.current) return;

    const initTerminal = async () => {
      const term = new XTerm({
        cursorBlink: true,
        theme: {
          background: "#1e1e1e",
          foreground: "#d4d4d4",
          cursor: "#ffffff",
          selectionBackground: "#4d4d4d",
        },
        fontFamily: '"JetBrains Mono", monospace',
        fontSize: 14,
        allowProposedApi: true,
      });

      // Initialize Addons
      const fitAddon = new FitAddon();
      const webLinksAddon = new WebLinksAddon();
      const searchAddon = new SearchAddon();
      const unicode11Addon = new Unicode11Addon();
      
      term.loadAddon(fitAddon);
      term.loadAddon(webLinksAddon);
      term.loadAddon(searchAddon);
      term.loadAddon(unicode11Addon);
      
      // WebGL might fail in some environments, wrap in try-catch
      try {
        const webglAddon = new WebglAddon();
        webglAddon.onContextLoss(e => {
          webglAddon.dispose();
        });
        term.loadAddon(webglAddon);
      } catch (e) {
        console.warn("WebGL addon failed to load, falling back to canvas renderer", e);
      }

      term.unicode.activeVersion = '11';

      // Intercept keys when suggestions are shown
      term.attachCustomKeyEventHandler((e) => {
        // We need to know if suggestions are shown. We can check the DOM for the suggestions panel.
        const suggestionsPanel = document.getElementById("hintshell-suggestions");
        if (suggestionsPanel) {
          if (e.key === "ArrowUp" || e.key === "ArrowDown" || e.key === "Tab") {
            return false; // Prevent xterm from handling this
          }
        }
        return true;
      });

      term.open(terminalRef.current!);
      fitAddon.fit();

      xtermRef.current = term;
      fitAddonRef.current = fitAddon;

      const shell = shellRef.current;
      await shell.init();
      term.write(await shell.getPrompt());

      const currentLineRef = { current: "" };

      term.onData(async (e) => {
        const char = e;

        // Handle Enter
        if (char === "\r") {
          term.write("\r\n");
          const cmd = currentLineRef.current.trim();
          if (cmd) {
            // Check for Nano command
            if (cmd.startsWith("nano")) {
              const args = cmd.split(/\s+/);
              const filename = args[1];
              if (filename) {
                let content = "";
                try {
                  content = await shell.vfs.cat(filename);
                } catch (e) {
                  // File doesn't exist, start empty
                }
                setNanoFile(filename);
                setNanoContent(content);
                setIsNanoOpen(true);
                
                // Add to history manually since we bypass shell.execute
                await db.table('history').add({
                  command: cmd,
                  timestamp: Date.now()
                });
                setHistory((prev) => [...prev, cmd]);
                
                // Trigger lesson verification for nano
                if (onCommandExecuted) onCommandExecuted();
                if (onCommandParsed) onCommandParsed(cmd, shell.vfs);

                currentLineRef.current = "";
                setInput("");
                setShowSuggestions(false);
                return;
              } else {
                 term.write("Usage: nano <filename>\r\n");
              }
            } else if (cmd === "clear") {
              term.clear();
            } else {
              const output = await shell.execute(cmd);
              if (output === "__TOP_MODE__") {
                setIsTopOpen(true);
                
                // Trigger lesson verification for top
                if (onCommandExecuted) onCommandExecuted();
                if (onCommandParsed) onCommandParsed(cmd, shell.vfs);

                currentLineRef.current = "";
                setInput("");
                setShowSuggestions(false);
                return;
              }
              if (output) {
                term.write(output.replace(/\n/g, "\r\n") + "\r\n");
              }
            }
            
            // Save to DB (if not nano, which handled it above)
            if (!cmd.startsWith("nano")) {
              await db.table('history').add({
                command: cmd,
                timestamp: Date.now()
              });
              setHistory((prev) => [...prev, cmd]);
            }

            if (onCommandExecuted) onCommandExecuted();
            if (onCommandParsed) onCommandParsed(cmd, shell.vfs);
          }
          currentLineRef.current = "";
          setInput("");
          setShowSuggestions(false);
          term.write(await shell.getPrompt());
          return;
        }

      // Handle Backspace
      if (char === "\x7F") {
        if (currentLineRef.current.length > 0) {
          currentLineRef.current = currentLineRef.current.slice(0, -1);
          term.write("\b \b");
          setInput(currentLineRef.current);
          updateSuggestions(currentLineRef.current);
        }
        return;
      }

      // Handle Tab (Autocomplete)
      if (char === "\t") {
        // We will handle this in onKey to prevent default
        return;
      }

      // Printable characters
      if (
        char >= String.fromCharCode(0x20) &&
        char <= String.fromCharCode(0x7e)
      ) {
        currentLineRef.current += char;
        term.write(char);
        setInput(currentLineRef.current);
        updateSuggestions(currentLineRef.current);
      }
    });

    const handleAutocomplete = (e: Event) => {
      const customEvent = e as CustomEvent<string>;
      currentLineRef.current = customEvent.detail;
    };
    window.addEventListener("terminal-autocomplete", handleAutocomplete);

    term.onKey(({ key, domEvent }) => {
      if (domEvent.key === "ArrowUp" || domEvent.key === "ArrowDown") {
        // If suggestions are visible, navigate them
        // We need to handle this in React state, but term.onKey runs outside React's render cycle easily.
        // We'll dispatch a custom event or use a ref.
      }
    });

      const handleResize = () => {
        fitAddon.fit();
        // Trigger updatePos on resize to recalculate terminal dimensions
        if (xtermRef.current && terminalRef.current) {
           const term = xtermRef.current;
           const termEl = terminalRef.current;
           const cellWidth = termEl.clientWidth / term.cols;
           const cellHeight = termEl.clientHeight / term.rows;
           const x = term.buffer.active.cursorX * cellWidth;
           const y = (term.buffer.active.cursorY + 1) * cellHeight;
           
           const bufferLine = term.buffer.active.getLine(term.buffer.active.cursorY);
           const lineText = bufferLine ? bufferLine.translateToString(true) : "";
           const isAtEnd = term.buffer.active.cursorX >= lineText.length;

           setCursorPos({ x, y, cellHeight, terminalHeight: termEl.clientHeight, isAtEnd });
        }
      };
      window.addEventListener("resize", handleResize);

      return () => {
        window.removeEventListener("resize", handleResize);
        window.removeEventListener("terminal-autocomplete", handleAutocomplete);
        term.dispose();
      };
    };

    const cleanup = initTerminal();
    
    return () => {
      cleanup.then(fn => fn && fn());
    };
  }, []); // Re-init if history changes? No, history is ref-accessed or state-accessed. 

  const historyRef = useRef(history);
  useEffect(() => { historyRef.current = history; }, [history]);

  // Update cursor position
  useEffect(() => {
    const term = xtermRef.current;
    const termEl = terminalRef.current;
    if (!term || !termEl) return;

    const updatePos = () => {
      const cellWidth = termEl.clientWidth / term.cols;
      const cellHeight = termEl.clientHeight / term.rows;

      // Calculate cursor position relative to the terminal container
      const x = term.buffer.active.cursorX * cellWidth;
      const y = (term.buffer.active.cursorY + 1) * cellHeight;

      // Check if cursor is at the end of the line
      const bufferLine = term.buffer.active.getLine(term.buffer.active.cursorY);
      const lineText = bufferLine ? bufferLine.translateToString(true) : "";
      const isAtEnd = term.buffer.active.cursorX >= lineText.length;

      setCursorPos({ x, y, cellHeight, terminalHeight: termEl.clientHeight, isAtEnd });
    };

    term.onCursorMove(updatePos);
    updatePos();
  }, [input]);

  // Handle keyboard navigation for suggestions
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!showSuggestions || suggestions.length === 0) return;

      if (e.key === "ArrowDown") {
        e.preventDefault();
        setSelectedIndex((prev) => (prev + 1) % suggestions.length);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setSelectedIndex(
          (prev) => (prev - 1 + suggestions.length) % suggestions.length,
        );
      } else if (e.key === "Tab" || e.key === "Enter") {
        if (e.key === "Tab") e.preventDefault();

        const selected = suggestions[selectedIndex];
        if (selected && xtermRef.current) {
          const term = xtermRef.current;
          
          // Determine what to replace
          const parts = input.split(" ");
          let newInput = "";
          if (parts.length > 1) {
             parts.pop();
             newInput = parts.join(" ") + " " + selected.text;
          } else {
             newInput = selected.text;
          }

          // Clear current input in terminal
          // This is tricky because we don't know exactly how many chars to delete if we wrapped lines
          // But for simple single line:
          for (let i = 0; i < input.length; i++) {
            term.write("\b \b");
          }
          // Write new input
          term.write(newInput);

          const event = new CustomEvent("terminal-autocomplete", {
            detail: newInput,
          });
          window.dispatchEvent(event);

          setInput(newInput);
          setShowSuggestions(false);
        }
      } else if (e.key === "Escape") {
        setShowSuggestions(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [showSuggestions, suggestions, selectedIndex, input]);

  // Calculate suggestion box position
  const suggestionBoxHeight = 200; // Estimated max height
  const spaceBelow = cursorPos.terminalHeight - cursorPos.y;
  const showAbove = spaceBelow < suggestionBoxHeight && cursorPos.y > suggestionBoxHeight;

  const suggestionStyle = showAbove
    ? {
        left: `${Math.max(10, Math.min(cursorPos.x + 20, (terminalRef.current?.clientWidth || window.innerWidth) - 280))}px`,
        bottom: `${cursorPos.terminalHeight - (cursorPos.y - cursorPos.cellHeight) + 4}px`,
        top: 'auto'
      }
    : {
        left: `${Math.max(10, Math.min(cursorPos.x + 20, (terminalRef.current?.clientWidth || window.innerWidth) - 280))}px`,
        top: `${cursorPos.y + 4}px`,
        bottom: 'auto'
      };

  // Calculate Ghost Text
  const topSuggestion = suggestions[0];
  let ghostText = "";
  
  if (topSuggestion && input.trim().length > 0) {
    const parts = input.split(" ");
    const lastToken = parts[parts.length - 1];
    
    // Case 1: Full line match (Hint or History)
    if (topSuggestion.text.startsWith(input)) {
      ghostText = topSuggestion.text.slice(input.length);
    } 
    // Case 2: Token match (Command/Arg completion)
    else if (topSuggestion.text.startsWith(lastToken)) {
      ghostText = topSuggestion.text.slice(lastToken.length);
    }
  }

  return (
    <div className="relative w-full h-full bg-[#1e1e1e] rounded-lg overflow-hidden border border-white/10 shadow-2xl">
      <div className="flex items-center px-4 py-2 bg-[#2d2d2d] border-b border-white/5">
        <div className="flex space-x-2">
          <div className="w-3 h-3 rounded-full bg-red-500"></div>
          <div className="w-3 h-3 rounded-full bg-yellow-500"></div>
          <div className="w-3 h-3 rounded-full bg-green-500"></div>
        </div>
        <div className="mx-auto flex items-center text-xs text-gray-400 font-mono">
          <TerminalIcon size={14} className="mr-2" />
          HintShell
        </div>
      </div>

      <div ref={terminalRef} className="w-full h-[calc(100%-40px)] p-4 relative" />

      {/* Ghost Text Overlay */}
      {ghostText && cursorPos.isAtEnd && !isNanoOpen && !isTopOpen && (
        <div 
          className="absolute pointer-events-none font-mono text-sm text-gray-500 opacity-50 whitespace-pre"
          style={{
            left: `${cursorPos.x + 16}px`, // +16 for padding-left
            top: `${cursorPos.y - cursorPos.cellHeight + 16}px`, // +16 for padding-top, adjust for cell height
            lineHeight: `${cursorPos.cellHeight}px`,
            height: `${cursorPos.cellHeight}px`
          }}
        >
          {ghostText}
        </div>
      )}

      {isNanoOpen && (
        <div className="absolute top-[40px] left-0 right-0 bottom-0 z-40">
          <NanoEditor 
            filename={nanoFile}
            initialContent={nanoContent}
            onSave={async (content) => {
              await shellRef.current.vfs.writeFile(nanoFile, content);
              if (onCommandExecuted) onCommandExecuted(); // Refresh file explorer
            }}
            onExit={() => {
              setIsNanoOpen(false);
              xtermRef.current?.focus();
              shellRef.current.getPrompt().then(p => {
                xtermRef.current?.write(p);
              });
            }}
          />
        </div>
      )}

      {isTopOpen && (
        <div className="absolute top-[40px] left-0 right-0 bottom-0 z-40">
          <TopMonitor 
            onExit={() => {
              setIsTopOpen(false);
              xtermRef.current?.focus();
              shellRef.current.getPrompt().then(p => {
                xtermRef.current?.write("\r\n" + p);
              });
            }}
          />
        </div>
      )}

      {showSuggestions && suggestions.length > 0 && !isNanoOpen && (
        <div
          id="hintshell-suggestions"
          className="absolute z-50 bg-[#252526] border border-[#454545] rounded-md shadow-xl overflow-hidden min-w-[250px] max-w-[90vw]"
          style={suggestionStyle}
        >
          <div className="px-3 py-1.5 text-xs font-semibold text-gray-400 border-b border-[#454545] flex items-center justify-between bg-[#2d2d2d]">
            <span>Gợi ý</span>
            <span className="text-[10px] opacity-70">Tab để chọn</span>
          </div>
          <ul className="py-1 max-h-[200px] overflow-y-auto">
            {suggestions.map((sug, idx) => (
              <li
                key={idx}
                className={`px-3 py-2 text-sm font-mono flex items-start justify-between cursor-pointer transition-colors ${
                  idx === selectedIndex
                    ? "bg-[#094771] text-white"
                    : "text-gray-300 hover:bg-[#2a2d2e]"
                }`}
                onClick={() => {
                  setSelectedIndex(idx);
                  // Trigger accept logic (same as Tab)
                  const parts = input.split(" ");
                  let newInput = "";
                  if (parts.length > 1) {
                     parts.pop();
                     newInput = parts.join(" ") + " " + sug.text;
                  } else {
                     newInput = sug.text;
                  }
                  
                  if (xtermRef.current) {
                    const term = xtermRef.current;
                    for (let i = 0; i < input.length; i++) {
                      term.write("\b \b");
                    }
                    term.write(newInput);
                  }
                  
                  const event = new CustomEvent("terminal-autocomplete", {
                    detail: newInput,
                  });
                  window.dispatchEvent(event);
                  
                  setInput(newInput);
                  setShowSuggestions(false);
                  xtermRef.current?.focus();
                }}
              >
                <div className="flex items-center space-x-2 shrink-0 mr-2">
                  {sug.source === "ai" && (
                    <Sparkles size={14} className="text-purple-400 shrink-0" />
                  )}
                  {sug.source === "history" && (
                    <History size={14} className="text-blue-400 shrink-0" />
                  )}
                  {sug.source === "command" && (
                    <Command size={14} className="text-green-400 shrink-0" />
                  )}
                  {sug.source === "hint" && (
                    <Lightbulb size={14} className="text-yellow-400 shrink-0" />
                  )}
                  <span className="font-medium whitespace-nowrap">{sug.text}</span>
                </div>
                
                {sug.description && (
                  <span className={`text-xs text-right break-words flex-1 ${idx === selectedIndex ? "text-blue-200" : "text-gray-500"}`}>
                    {sug.description}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

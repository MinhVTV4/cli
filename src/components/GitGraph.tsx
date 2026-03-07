import React, { useEffect, useState, useMemo } from 'react';
import { gitService, GitState, GitCommit } from '../vfs/git';
import { GitBranch, GitCommit as GitCommitIcon, GitMerge, RefreshCw } from 'lucide-react';

interface GitGraphProps {
  refreshTrigger: number;
}

interface GraphNode {
  commit: GitCommit;
  x: number;
  y: number;
  lane: number;
  color: string;
}

interface GraphLink {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  isMerge: boolean;
}

const COLORS = [
  '#3b82f6', // blue
  '#10b981', // green
  '#f59e0b', // amber
  '#ef4444', // red
  '#8b5cf6', // violet
  '#ec4899', // pink
  '#06b6d4', // cyan
];

export function GitGraph({ refreshTrigger }: GitGraphProps) {
  const [repoPath, setRepoPath] = useState<string | null>(null);
  const [state, setState] = useState<GitState | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const loadGit = async () => {
      setLoading(true);
      try {
        const repos = await gitService.findAllRepos();
        if (repos.length > 0) {
          const repo = repos[0]; // Just show the first one for now
          setRepoPath(repo.path);
          const s = await gitService.getGitState(repo.id);
          setState(s);
        } else {
          setRepoPath(null);
          setState(null);
        }
      } catch (e) {
        console.error("Failed to load git graph", e);
      } finally {
        setLoading(false);
      }
    };
    loadGit();
  }, [refreshTrigger]);

  const { nodes, links, height } = useMemo(() => {
    if (!state) return { nodes: [], links: [], height: 0 };

    const commits = Object.values(state.commits).sort((a, b) => b.timestamp - a.timestamp);
    const nodes: GraphNode[] = [];
    const links: GraphLink[] = [];
    
    // Map commit hash to lane index
    const lanes: (string | null)[] = [];
    const commitLaneMap = new Map<string, number>();

    // Helper to get a color for a lane
    const getLaneColor = (lane: number) => COLORS[lane % COLORS.length];

    // Process commits to assign lanes
    commits.forEach((commit, index) => {
      let lane = commitLaneMap.get(commit.hash);

      if (lane === undefined) {
        // If not assigned (e.g. branch tip), find first empty lane or add new
        lane = lanes.findIndex(l => l === null);
        if (lane === -1) {
          lane = lanes.length;
          lanes.push(null);
        }
      }

      // Occupy this lane
      lanes[lane] = commit.hash;
      commitLaneMap.set(commit.hash, lane);

      nodes.push({
        commit,
        x: lane * 24 + 14, // 24px per lane, 14px padding
        y: index * 40 + 20, // 40px per row
        lane,
        color: getLaneColor(lane)
      });

      // Prepare parents
      commit.parents.forEach((parentHash, i) => {
        let parentLane = commitLaneMap.get(parentHash);

        if (parentLane === undefined) {
          if (i === 0) {
            // First parent stays in same lane if possible
             // Check if lane is free for next step? 
             // Simplified: just keep it.
             parentLane = lane!;
          } else {
            // Merge parent: find new lane
            parentLane = lanes.findIndex(l => l === null);
            if (parentLane === -1) {
              parentLane = lanes.length;
              lanes.push(null);
            }
          }
          commitLaneMap.set(parentHash, parentLane);
        }

        // We can't draw the link yet because we don't know parent's Y
        // But we can store the relationship and draw later?
        // Or we can just look up parent node later if we process all nodes first?
        // Actually, we are iterating in order. Parent is "future" (lower down).
        // We need 2 passes or just know that parent will be processed later.
      });
      
      // Clear lane if this commit is the last one using it?
      // No, we need to keep it for parents.
      // Actually, we update the lane tip.
      // If this commit has parents, the lane continues to the first parent.
      // If no parents (init), lane becomes free.
      if (commit.parents.length > 0) {
        lanes[lane!] = commit.parents[0]; // Continue lane to first parent
        // Other parents already got assigned new lanes above
      } else {
        lanes[lane!] = null; // End of branch (init commit)
      }
    });

    // Second pass to generate links now that all nodes have coordinates
    nodes.forEach(node => {
      node.commit.parents.forEach(parentHash => {
        const parentNode = nodes.find(n => n.commit.hash === parentHash);
        if (parentNode) {
          links.push({
            x1: node.x,
            y1: node.y,
            x2: parentNode.x,
            y2: parentNode.y,
            color: node.color, // Link color matches child
            isMerge: node.commit.parents.length > 1
          });
        }
      });
    });

    return { nodes, links, height: commits.length * 40 + 40 };
  }, [state]);

  if (loading && !state) return <div className="p-4 text-gray-500 text-sm">Loading Git Graph...</div>;
  
  if (!repoPath || !state) return (
    <div className="h-full flex flex-col bg-[#1e1e1e]">
        <div className="flex items-center px-4 py-2 bg-[#2d2d2d] border-b border-white/5">
            <div className="text-xs text-gray-400 font-mono flex items-center">
            <GitBranch size={14} className="mr-2" />
            Git Graph
            </div>
        </div>
        <div className="flex-1 flex flex-col items-center justify-center text-gray-500 p-4 text-center">
            <GitBranch size={48} className="mb-4 opacity-20" />
            <p className="text-sm">No Git repository found.</p>
            <p className="text-xs mt-2 opacity-60">Try running <code className="bg-gray-800 px-1 rounded text-gray-300">git init</code></p>
        </div>
    </div>
  );

  return (
    <div className="h-full flex flex-col bg-[#1e1e1e]">
      <div className="flex items-center justify-between px-4 py-2 bg-[#2d2d2d] border-b border-white/5">
        <div className="text-xs text-gray-400 font-mono flex items-center truncate max-w-[150px]">
          <GitBranch size={14} className="mr-2 shrink-0" />
          <span className="truncate">{repoPath || '/'} ({state.currentBranch})</span>
        </div>
        <div className="flex items-center space-x-2 shrink-0">
           <span className="text-[10px] bg-blue-500/20 text-blue-400 px-1.5 py-0.5 rounded">
             {Object.keys(state.commits).length} commits
           </span>
        </div>
      </div>
      
      <div className="flex-1 overflow-auto relative bg-[#1e1e1e]">
        <svg width="100%" height={height} className="absolute top-0 left-0 pointer-events-none">
          {links.map((link, i) => {
            // Bezier curve
            const cp1y = link.y1 + (link.y2 - link.y1) * 0.5;
            const cp2y = link.y1 + (link.y2 - link.y1) * 0.5;
            const d = `M ${link.x1} ${link.y1} C ${link.x1} ${cp1y}, ${link.x2} ${cp2y}, ${link.x2} ${link.y2}`;
            
            return (
              <path
                key={i}
                d={d}
                stroke={link.color}
                strokeWidth="2"
                fill="none"
                opacity="0.5"
              />
            );
          })}
        </svg>

        <div className="relative" style={{ height }}>
          {nodes.map((node) => {
            const branches = Object.entries(state.branches)
              .filter(([_, hash]) => hash === node.commit.hash)
              .map(([name]) => name);
            
            const isHead = state.branches[state.currentBranch] === node.commit.hash;

            return (
              <div 
                key={node.commit.hash} 
                className="absolute flex items-center group w-full hover:bg-white/5 transition-colors"
                style={{ top: node.y - 14, left: 0, paddingLeft: node.x + 10 }}
              >
                {/* Dot */}
                <div 
                  className={`absolute w-3 h-3 rounded-full border-2 z-10 transition-transform group-hover:scale-125`}
                  style={{ 
                    left: node.x - 6, 
                    top: 14,
                    backgroundColor: '#1e1e1e',
                    borderColor: node.color
                  }}
                />

                {/* Content */}
                <div className="ml-4 flex-1 min-w-0 py-1 pr-4 border-b border-white/5">
                  <div className="flex items-center flex-wrap gap-2">
                    <span className="font-mono text-[10px] text-yellow-500 opacity-80">{node.commit.hash.slice(0, 7)}</span>
                    {branches.map(b => (
                      <span key={b} className={`
                        text-[10px] px-1.5 rounded font-medium border flex items-center
                        ${b === state.currentBranch 
                          ? 'bg-green-500/20 text-green-400 border-green-500/30' 
                          : 'bg-gray-700 text-gray-300 border-gray-600'}
                      `}>
                        <GitBranch size={8} className="mr-1" />
                        {b}
                      </span>
                    ))}
                    {isHead && <span className="text-[10px] text-blue-400 font-bold ml-1">HEAD</span>}
                  </div>
                  <p className="text-sm text-gray-200 font-medium truncate mt-0.5">{node.commit.message}</p>
                  <div className="flex items-center text-[10px] text-gray-500">
                    <span>{node.commit.author.split('<')[0].trim()}</span>
                    <span className="mx-1">•</span>
                    <span>{new Date(node.commit.timestamp).toLocaleTimeString()}</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

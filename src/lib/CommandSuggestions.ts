import { VFSCommands } from "../vfs/commands";
import { vfsCore } from "../vfs/core";
import { gitService } from "../vfs/git";

export interface SuggestionItem {
  value: string;
  description?: string;
}

const COMMAND_DESCRIPTIONS: Record<string, string> = {
  ls: "Liệt kê nội dung thư mục",
  cd: "Thay đổi thư mục làm việc",
  mkdir: "Tạo thư mục mới",
  rm: "Xóa tệp hoặc thư mục",
  cp: "Sao chép tệp hoặc thư mục",
  mv: "Di chuyển hoặc đổi tên tệp",
  touch: "Tạo tệp rỗng / Cập nhật thời gian",
  cat: "Xem nội dung tệp",
  echo: "In một dòng văn bản",
  grep: "Tìm kiếm văn bản trong tệp",
  find: "Tìm kiếm tệp trong thư mục",
  chmod: "Thay đổi quyền truy cập tệp",
  sudo: "Chạy lệnh với quyền admin",
  whoami: "Hiển thị người dùng hiện tại",
  clear: "Xóa màn hình terminal",
  history: "Hiển thị lịch sử lệnh",
  help: "Hiển thị thông tin trợ giúp",
  git: "Hệ thống quản lý phiên bản phân tán",
  curl: "Tải dữ liệu từ URL",
  docker: "Nền tảng chạy container",
  npm: "Trình quản lý gói Node.js",
  node: "Môi trường chạy JavaScript Node.js",
  ps: "Xem các tiến trình đang chạy",
  kill: "Dừng một tiến trình",
  top: "Xem tài nguyên hệ thống",
  nano: "Trình soạn thảo văn bản đơn giản",
  vim: "Trình soạn thảo văn bản nâng cao"
};

const ARGUMENT_SUGGESTIONS: Record<string, SuggestionItem[]> = {
  // File System
  ls: [
    { value: "-l", description: "chi tiết (quyền, kích thước...)" },
    { value: "-a", description: "hiển thị cả tệp ẩn" },
    { value: "-la", description: "chi tiết + tệp ẩn" },
    { value: "-R", description: "liệt kê đệ quy thư mục con" }
  ],
  cd: [
    { value: "..", description: "thư mục cha" },
    { value: "~", description: "thư mục cá nhân (home)" },
    { value: "/", description: "thư mục gốc (root)" }
  ],
  mkdir: [
    { value: "-p", description: "tạo cả thư mục cha nếu chưa có" }
  ],
  rm: [
    { value: "-r", description: "xóa đệ quy (thư mục)" },
    { value: "-f", description: "xóa bắt buộc (không hỏi)" },
    { value: "-rf", description: "xóa đệ quy và bắt buộc" }
  ],
  cp: [
    { value: "-r", description: "sao chép đệ quy (thư mục)" }
  ],
  mv: [],
  touch: [],
  cat: [],
  echo: [],
  grep: [
    { value: "-r", description: "tìm đệ quy" },
    { value: "-i", description: "không phân biệt hoa thường" },
    { value: "-v", description: "đảo ngược kết quả tìm kiếm" }
  ],
  find: [
    { value: ".", description: "thư mục hiện tại" },
    { value: "-name", description: "tìm theo tên" }
  ],
  chmod: [
    { value: "+x", description: "thêm quyền thực thi" },
    { value: "777", description: "toàn quyền (rwx) cho tất cả" },
    { value: "755", description: "rwx cho chủ, rx cho người khác" },
    { value: "644", description: "rw cho chủ, r cho người khác" }
  ],
  
  // System
  sudo: [],
  whoami: [],
  clear: [],
  history: [],
  help: [],
  
  // Git
  git: [
    { value: "init", description: "Khởi tạo kho chứa Git mới" },
    { value: "clone", description: "Sao chép kho chứa từ xa" },
    { value: "status", description: "Xem trạng thái thay đổi" },
    { value: "add .", description: "Thêm tất cả thay đổi vào Staging" },
    { value: "commit -m", description: "Lưu thay đổi với ghi chú" },
    { value: "push", description: "Đẩy thay đổi lên server" },
    { value: "pull", description: "Kéo thay đổi từ server về" },
    { value: "branch", description: "Quản lý nhánh (liệt kê, tạo, xóa)" },
    { value: "checkout", description: "Chuyển nhánh hoặc khôi phục tệp" },
    { value: "merge", description: "Hợp nhất nhánh khác vào nhánh hiện tại" },
    { value: "log", description: "Xem lịch sử commit" },
    { value: "diff", description: "Xem chi tiết thay đổi" },
    { value: "remote add origin", description: "Thêm kho chứa từ xa" }
  ],

  // Network
  curl: [
    { value: "-X GET", description: "Gửi yêu cầu GET" },
    { value: "-X POST", description: "Gửi yêu cầu POST" },
    { value: "-d '{}'", description: "Dữ liệu POST (JSON)" },
    { value: "-H 'Content-Type: application/json'", description: "Thêm header tùy chỉnh" },
    { value: "-I", description: "Chỉ xem thông tin header" }
  ],

  // Docker
  docker: [
    { value: "run", description: "Chạy lệnh trong container mới" },
    { value: "ps", description: "Liệt kê các container" },
    { value: "images", description: "Liệt kê các image" },
    { value: "stop", description: "Dừng container đang chạy" },
    { value: "rm", description: "Xóa container" },
    { value: "rmi", description: "Xóa image" },
    { value: "pull", description: "Tải image từ registry" },
    { value: "build -t", description: "Xây dựng image từ Dockerfile" }
  ],

  // Node/NPM
  npm: [
    { value: "install", description: "Cài đặt gói thư viện" },
    { value: "init", description: "Tạo tệp package.json" },
    { value: "start", description: "Chạy script start" },
    { value: "test", description: "Chạy script test" },
    { value: "run", description: "Chạy script tùy chỉnh" }
  ],
  node: [
    { value: "-v", description: "xem phiên bản node" },
    { value: "--version", description: "xem phiên bản node" }
  ],

  // Process Management
  ps: [
    { value: "aux", description: "xem tất cả tiến trình" }
  ],
  kill: [
    { value: "-9", description: "bắt buộc dừng (SIGKILL)" }
  ],
  top: [],

  // Editors
  nano: [],
  vim: []
};

async function suggestPath(
  partialPath: string, 
  vfs: VFSCommands, 
  onlyDirectories: boolean = false
): Promise<SuggestionItem[]> {
  let parentPath = ".";
  let prefix = partialPath;
  
  const lastSlashIndex = partialPath.lastIndexOf('/');
  if (lastSlashIndex !== -1) {
    parentPath = partialPath.substring(0, lastSlashIndex) || "/";
    prefix = partialPath.substring(lastSlashIndex + 1);
  }

  try {
    const parentNode = await vfs.resolvePath(parentPath);
    
    if (!parentNode || parentNode.type !== 'directory') {
      return [];
    }

    const children = await vfsCore.getChildren(parentNode.id);
    
    return children
      .filter(child => child.name.startsWith(prefix))
      .filter(child => !onlyDirectories || child.type === 'directory')
      .map(child => {
        const isDir = child.type === 'directory';
        const suffix = isDir ? '/' : '';
        
        let fullValue = "";
        if (parentPath === "." && !partialPath.startsWith("./") && !partialPath.startsWith("/")) {
           fullValue = child.name + suffix;
        } else {
           const cleanParent = parentPath === "/" ? "" : parentPath;
           fullValue = `${cleanParent}/${child.name}${suffix}`;
        }

        return {
          value: fullValue,
          description: isDir ? "Thư mục" : "Tệp tin"
        };
      });

  } catch (e) {
    return [];
  }
}

async function suggestGitBranches(vfs: VFSCommands): Promise<SuggestionItem[]> {
  try {
    const repo = await gitService.findRepoRoot(vfs.cwdId);
    if (!repo) return [];
    const state = await gitService.getGitState(repo.id);
    return Object.keys(state.branches).map(b => ({
      value: b,
      description: "Nhánh Git"
    }));
  } catch (e) {
    return [];
  }
}

async function suggestNpmScripts(vfs: VFSCommands): Promise<SuggestionItem[]> {
  try {
    const pkgNode = await vfs.resolvePath("package.json");
    if (!pkgNode || pkgNode.type !== 'file' || !pkgNode.content) return [];
    
    const pkg = JSON.parse(pkgNode.content);
    if (pkg.scripts) {
      return Object.keys(pkg.scripts).map(s => ({
        value: s,
        description: `npm script: ${pkg.scripts[s]}`
      }));
    }
    return [];
  } catch (e) {
    return [];
  }
}

export async function getDynamicSuggestions(
  input: string,
  vfs: VFSCommands
): Promise<SuggestionItem[]> {
  if (!input) return [];

  const parts = input.split(/\s+/);
  const cmd = parts[0];
  const isTypingCmd = parts.length === 1;
  const lastArg = input.endsWith(" ") ? "" : parts[parts.length - 1];
  
  // 1. Command Autocomplete
  if (isTypingCmd) {
    return Object.keys(COMMAND_DESCRIPTIONS)
      .filter(c => c.startsWith(cmd))
      .map(c => ({
        value: c + " ", // Add space for convenience
        description: COMMAND_DESCRIPTIONS[c]
      }));
  }

  // 2. Argument Autocomplete
  const suggestions: SuggestionItem[] = [];

  // Static suggestions (flags, subcommands)
  if (ARGUMENT_SUGGESTIONS[cmd]) {
    const staticMatches = ARGUMENT_SUGGESTIONS[cmd]
      .filter(s => s.value.startsWith(lastArg));
    suggestions.push(...staticMatches);
  }

  // Dynamic Path Autocomplete
  const pathCommands = ['cd', 'ls', 'cat', 'nano', 'rm', 'cp', 'mv', 'touch', 'chmod', 'grep', 'node'];
  if (pathCommands.includes(cmd)) {
    const onlyDirs = cmd === 'cd';
    const pathMatches = await suggestPath(lastArg, vfs, onlyDirs);
    suggestions.push(...pathMatches);
  }

  // Git Dynamic Autocomplete
  if (cmd === 'git') {
    const subCmd = parts[1];
    if ((subCmd === 'checkout' || subCmd === 'merge' || subCmd === 'branch') && parts.length >= 2) {
       const branches = await suggestGitBranches(vfs);
       const branchMatches = branches.filter(b => b.value.startsWith(lastArg));
       suggestions.push(...branchMatches);
    }
  }

  // NPM Dynamic Autocomplete
  if (cmd === 'npm') {
    const subCmd = parts[1];
    if (subCmd === 'run' && parts.length >= 2) {
       const scripts = await suggestNpmScripts(vfs);
       const scriptMatches = scripts.filter(s => s.value.startsWith(lastArg));
       suggestions.push(...scriptMatches);
    }
  }

  // Deduplicate by value
  const uniqueSuggestions = new Map<string, SuggestionItem>();
  suggestions.forEach(s => {
    if (!uniqueSuggestions.has(s.value)) {
      uniqueSuggestions.set(s.value, s);
    }
  });

  return Array.from(uniqueSuggestions.values());
}

// Export for backward compatibility if needed
export const COMMAND_SUGGESTIONS = ARGUMENT_SUGGESTIONS;

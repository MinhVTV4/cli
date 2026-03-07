
export interface Diagnosis {
  explanation: string;
  suggestion?: string;
  fixCommand?: string;
}

export class ErrorDoctor {
  static diagnose(command: string, args: string[], errorMessage: string): Diagnosis | null {
    const error = errorMessage.toLowerCase();

    // 1. File System Errors
    if (error.includes("no such file or directory")) {
      const target = args[1] || "tập tin/thư mục";
      
      if (command === "cd") {
        return {
          explanation: `Thư mục '${target}' không tồn tại.`,
          suggestion: "Dùng lệnh 'ls' để xem các thư mục hiện có hoặc kiểm tra lại chính tả.",
          fixCommand: "ls"
        };
      }
      if (command === "cat" || command === "nano") {
        return {
          explanation: `Không tìm thấy tập tin '${target}'.`,
          suggestion: "Kiểm tra lại tên tập tin hoặc dùng 'ls' để liệt kê danh sách.",
          fixCommand: "ls"
        };
      }
      if (command === "git" && args[1] === "add") {
         return {
            explanation: `Không tìm thấy tập tin '${args[2]}' để thêm vào.`,
            suggestion: "Kiểm tra lại đường dẫn tập tin.",
            fixCommand: "ls"
         }
      }
      return {
        explanation: `Không thể tìm thấy '${target}'.`,
        suggestion: "Kiểm tra chính tả và đảm bảo đường dẫn chính xác."
      };
    }

    if (error.includes("is a directory")) {
      if (command === "cat" || command === "nano") {
        return {
          explanation: `'${args[1]}' là một thư mục, không phải tập tin.`,
          suggestion: `Dùng 'ls ${args[1]}' để xem bên trong, hoặc 'cd ${args[1]}' để truy cập vào đó.`,
          fixCommand: `ls ${args[1]}`
        };
      }
      return {
        explanation: "Thao tác này yêu cầu một tập tin, nhưng bạn đã cung cấp một thư mục.",
        suggestion: "Hãy thử chọn một tập tin bên trong thư mục này."
      };
    }

    if (error.includes("not a directory")) {
      if (command === "cd") {
        return {
          explanation: `'${args[1]}' là một tập tin, không phải thư mục.`,
          suggestion: "Bạn chỉ có thể 'cd' vào các thư mục.",
          fixCommand: `cat ${args[1]}` // Maybe they wanted to read it?
        };
      }
    }
    
    if (error.includes("file exists")) {
        if (command === "mkdir") {
            return {
                explanation: `Thư mục '${args[1]}' đã tồn tại.`,
                suggestion: "Chọn một tên khác hoặc dùng 'cd' để vào đó.",
                fixCommand: `cd ${args[1]}`
            }
        }
    }

    // 2. Git Errors
    if (command === "git") {
      if (error.includes("not a git repository")) {
        return {
          explanation: "Thư mục này chưa phải là kho lưu trữ Git.",
          suggestion: "Hãy khởi tạo nó trước để bắt đầu theo dõi các thay đổi.",
          fixCommand: "git init"
        };
      }
      if (error.includes("nothing specified, nothing added")) {
        return {
          explanation: "Bạn chưa chỉ định cho Git cần thêm gì.",
          suggestion: "Dùng 'git add <tên_file>' hoặc 'git add .' để thêm tất cả.",
          fixCommand: "git add ."
        };
      }
      if (error.includes("commit message required")) {
        return {
          explanation: "Git yêu cầu một tin nhắn để lưu bản ghi (snapshot).",
          suggestion: "Thêm cờ '-m' theo sau là tin nhắn của bạn trong dấu ngoặc kép.",
          fixCommand: 'git commit -m "Cập nhật của tôi"'
        };
      }
      if (error.includes("merge conflict")) {
        return {
          explanation: "Git không thể tự động gộp các thay đổi.",
          suggestion: "Bạn cần tự giải quyết xung đột trong các tập tin, sau đó add và commit chúng."
        };
      }
      if (error.includes("already exists")) {
          if (args[1] === "branch") {
              return {
                  explanation: `Nhánh '${args[2]}' đã tồn tại.`,
                  suggestion: "Dùng 'git checkout' để chuyển sang nhánh đó.",
                  fixCommand: `git checkout ${args[2]}`
              }
          }
      }
      if (error.includes("did not match any file(s) known to git")) {
          if (args[1] === "checkout") {
              return {
                  explanation: `Nhánh '${args[2]}' không tồn tại.`,
                  suggestion: "Tạo nó trước bằng 'git branch' hoặc kiểm tra lại tên.",
                  fixCommand: `git branch ${args[2]}`
              }
          }
      }
    }
    
    // 3. Command Not Found
    if (error.includes("command not found")) {
        // Simple Levenshtein distance or fuzzy match could go here, 
        // but for now we'll just give a generic helpful message.
        return {
            explanation: `Lệnh '${command}' không được nhận diện.`,
            suggestion: "Gõ 'help' để xem danh sách các lệnh khả dụng.",
            fixCommand: "help"
        }
    }
    
    // 4. Permission Errors
    if (error.includes("permission denied")) {
        return {
            explanation: "Bạn không có quyền thực hiện thao tác này.",
            suggestion: "Thử dùng 'sudo' trước lệnh (nếu áp dụng được).",
            fixCommand: `sudo ${command} ${args.join(' ')}`
        }
    }

    return null;
  }
}

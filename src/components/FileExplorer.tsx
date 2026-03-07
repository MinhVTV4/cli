import React, { useEffect, useState } from 'react';
import { db } from '../vfs/persistence';
import { VFSNode } from '../vfs/types';
import { Folder, FolderOpen, File, ChevronRight, ChevronDown, HardDrive, X } from 'lucide-react';
import { Modal } from './Modal';

export function FileExplorer({ refreshTrigger, onCommandExecuted }: { refreshTrigger: number; onCommandExecuted?: (cmd: string) => void }) {
  const [nodes, setNodes] = useState<VFSNode[]>([]);
  const [expanded, setExpanded] = useState<Set<string>>(new Set(['root']));
  const [selectedFile, setSelectedFile] = useState<VFSNode | null>(null);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; nodeId: string | null } | null>(null);

  // Modal State
  const [activeModal, setActiveModal] = useState<'new-file' | 'new-folder' | 'rename' | 'delete' | null>(null);
  const [modalNodeId, setModalNodeId] = useState<string | null>(null);
  const [modalInput, setModalInput] = useState('');

  useEffect(() => {
    const handleClickOutside = () => setContextMenu(null);
    window.addEventListener('click', handleClickOutside);
    return () => window.removeEventListener('click', handleClickOutside);
  }, []);

  useEffect(() => {
    const loadNodes = async () => {
      const allNodes = await db.nodes.toArray();
      setNodes(allNodes);
    };
    loadNodes();
  }, [refreshTrigger]);

  const handleContextMenu = (e: React.MouseEvent, nodeId: string | null) => {
    e.preventDefault();
    setContextMenu({ x: e.clientX, y: e.clientY, nodeId });
  };

  const getNodePath = (nodeId: string | null) => {
    const node = nodeId ? nodes.find(n => n.id === nodeId) : null;
    let path = '';
    if (node) {
       let curr = node;
       while (curr && curr.id !== 'root') {
         path = '/' + curr.name + path;
         curr = nodes.find(n => n.id === curr.parentId)!;
       }
       if (!path) path = '/'; // Root
    } else {
       path = '.'; // Current directory (root for now)
    }
    // Remove leading slash if it's not root
    if (path.startsWith('/') && path.length > 1) path = path.substring(1);
    return { path, node };
  };

  const handleAction = (action: string, nodeId: string | null) => {
    setContextMenu(null);
    const { node } = getNodePath(nodeId);
    
    if (action === 'new-file') {
      setActiveModal('new-file');
      setModalNodeId(nodeId);
      setModalInput('');
    } else if (action === 'new-folder') {
      setActiveModal('new-folder');
      setModalNodeId(nodeId);
      setModalInput('');
    } else if (action === 'rename') {
      if (node) {
        setActiveModal('rename');
        setModalNodeId(nodeId);
        setModalInput(node.name);
      }
    } else if (action === 'delete') {
      if (node) {
        setActiveModal('delete');
        setModalNodeId(nodeId);
      }
    }
  };

  const handleModalSubmit = () => {
    if (!onCommandExecuted) return;
    const { path, node } = getNodePath(modalNodeId);

    switch (activeModal) {
      case 'new-file':
        if (modalInput) {
          onCommandExecuted(`touch ${path === '/' || path === '.' ? '' : path + '/'}${modalInput}`);
        }
        break;
      case 'new-folder':
        if (modalInput) {
          onCommandExecuted(`mkdir ${path === '/' || path === '.' ? '' : path + '/'}${modalInput}`);
        }
        break;
      case 'rename':
        if (node && modalInput && modalInput !== node.name) {
           const parentPath = path.substring(0, path.lastIndexOf('/'));
           const newPath = (parentPath ? parentPath + '/' : '') + modalInput;
           onCommandExecuted(`mv ${path} ${newPath}`);
        }
        break;
      case 'delete':
        if (node) {
           onCommandExecuted(`rm ${node.type === 'directory' ? '-r ' : ''}${path}`);
        }
        break;
    }
    closeModal();
  };

  const closeModal = () => {
    setActiveModal(null);
    setModalNodeId(null);
    setModalInput('');
  };

  const toggleExpand = (id: string) => {
    setExpanded(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const rootNode = nodes.find(n => n.id === 'root');
  if (!rootNode) return <div className="p-4 text-gray-500 text-sm">Loading VFS...</div>;

  const getChildren = (parentId: string) => {
    return nodes.filter(n => n.parentId === parentId).sort((a, b) => {
      if (a.type === b.type) return a.name.localeCompare(b.name);
      return a.type === 'directory' ? -1 : 1;
    });
  };

  const renderNode = (node: VFSNode, depth: number = 0) => {
    const children = getChildren(node.id);
    const isDir = node.type === 'directory';
    const isExpanded = expanded.has(node.id);
    
    return (
      <div key={node.id} className="flex flex-col select-none">
        <div 
          className="flex items-center py-1 px-2 hover:bg-white/5 cursor-pointer text-sm text-gray-300 transition-colors"
          style={{ paddingLeft: `${depth * 16 + 8}px` }}
          onClick={() => {
            if (isDir) {
              toggleExpand(node.id);
            } else {
              setSelectedFile(node);
            }
          }}
          onContextMenu={(e) => handleContextMenu(e, node.id)}
        >
          {isDir ? (
            isExpanded ? <ChevronDown size={14} className="mr-1 text-gray-500" /> : <ChevronRight size={14} className="mr-1 text-gray-500" />
          ) : (
            <span className="w-[18px]" />
          )}
          {isDir ? (
            isExpanded ? <FolderOpen size={14} className="mr-2 text-blue-400" /> : <Folder size={14} className="mr-2 text-blue-400" />
          ) : (
            <File size={14} className="mr-2 text-gray-400" />
          )}
          <span className="truncate">{node.name}</span>
        </div>
        {isDir && isExpanded && children.map(child => renderNode(child, depth + 1))}
      </div>
    );
  };

  return (
    <div className="h-full flex flex-col bg-[#1e1e1e]">
      <div className="flex items-center px-4 py-2 bg-[#2d2d2d] border-b border-white/5">
        <div className="text-xs text-gray-400 font-mono flex items-center">
          <HardDrive size={14} className="mr-2" />
          IndexedDB VFS
        </div>
      </div>
      <div 
        className="flex-1 overflow-y-auto py-2"
        onContextMenu={(e) => handleContextMenu(e, null)}
      >
        {renderNode(rootNode)}
      </div>

      {selectedFile && (
        <Modal
          isOpen={!!selectedFile}
          onClose={() => setSelectedFile(null)}
          title={selectedFile.name}
          className="max-w-3xl h-[80vh]"
        >
          <pre className="text-sm font-mono text-gray-300 whitespace-pre-wrap break-words">
            {selectedFile.content || <span className="text-gray-600 italic">Empty file</span>}
          </pre>
        </Modal>
      )}
      {contextMenu && (
        <div 
          className="fixed z-50 bg-[#252526] border border-[#454545] rounded shadow-xl py-1 min-w-[150px]"
          style={{ top: contextMenu.y, left: contextMenu.x }}
        >
          <div 
            className="px-3 py-1.5 text-sm text-gray-300 hover:bg-[#094771] hover:text-white cursor-pointer flex items-center"
            onClick={() => handleAction('new-file', contextMenu.nodeId)}
          >
            <File size={14} className="mr-2" /> New File
          </div>
          <div 
            className="px-3 py-1.5 text-sm text-gray-300 hover:bg-[#094771] hover:text-white cursor-pointer flex items-center"
            onClick={() => handleAction('new-folder', contextMenu.nodeId)}
          >
            <Folder size={14} className="mr-2" /> New Folder
          </div>
          <div className="h-px bg-[#454545] my-1" />
          <div 
            className="px-3 py-1.5 text-sm text-gray-300 hover:bg-[#094771] hover:text-white cursor-pointer flex items-center"
            onClick={() => handleAction('rename', contextMenu.nodeId)}
          >
            Rename
          </div>
          <div 
            className="px-3 py-1.5 text-sm text-red-400 hover:bg-[#094771] hover:text-white cursor-pointer flex items-center"
            onClick={() => handleAction('delete', contextMenu.nodeId)}
          >
            Delete
          </div>
        </div>
      )}
      {/* Modals */}
      <Modal
        isOpen={activeModal === 'new-file'}
        onClose={closeModal}
        title="Create New File"
      >
        <div className="flex flex-col gap-4">
          <input
            type="text"
            value={modalInput}
            onChange={(e) => setModalInput(e.target.value)}
            placeholder="Enter file name..."
            className="w-full bg-[#3c3c3c] border border-white/10 rounded p-2 text-gray-200 focus:outline-none focus:border-blue-500"
            autoFocus
            onKeyDown={(e) => e.key === 'Enter' && handleModalSubmit()}
          />
          <div className="flex justify-end gap-2">
            <button onClick={closeModal} className="px-3 py-1.5 text-sm text-gray-400 hover:text-white">Cancel</button>
            <button onClick={handleModalSubmit} className="px-3 py-1.5 text-sm bg-blue-600 hover:bg-blue-500 text-white rounded">Create</button>
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={activeModal === 'new-folder'}
        onClose={closeModal}
        title="Create New Folder"
      >
        <div className="flex flex-col gap-4">
          <input
            type="text"
            value={modalInput}
            onChange={(e) => setModalInput(e.target.value)}
            placeholder="Enter folder name..."
            className="w-full bg-[#3c3c3c] border border-white/10 rounded p-2 text-gray-200 focus:outline-none focus:border-blue-500"
            autoFocus
            onKeyDown={(e) => e.key === 'Enter' && handleModalSubmit()}
          />
          <div className="flex justify-end gap-2">
            <button onClick={closeModal} className="px-3 py-1.5 text-sm text-gray-400 hover:text-white">Cancel</button>
            <button onClick={handleModalSubmit} className="px-3 py-1.5 text-sm bg-blue-600 hover:bg-blue-500 text-white rounded">Create</button>
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={activeModal === 'rename'}
        onClose={closeModal}
        title="Rename Item"
      >
        <div className="flex flex-col gap-4">
          <input
            type="text"
            value={modalInput}
            onChange={(e) => setModalInput(e.target.value)}
            placeholder="Enter new name..."
            className="w-full bg-[#3c3c3c] border border-white/10 rounded p-2 text-gray-200 focus:outline-none focus:border-blue-500"
            autoFocus
            onKeyDown={(e) => e.key === 'Enter' && handleModalSubmit()}
          />
          <div className="flex justify-end gap-2">
            <button onClick={closeModal} className="px-3 py-1.5 text-sm text-gray-400 hover:text-white">Cancel</button>
            <button onClick={handleModalSubmit} className="px-3 py-1.5 text-sm bg-blue-600 hover:bg-blue-500 text-white rounded">Rename</button>
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={activeModal === 'delete'}
        onClose={closeModal}
        title="Delete Item"
      >
        <div className="flex flex-col gap-4">
          <p className="text-gray-300">Are you sure you want to delete this item? This action cannot be undone.</p>
          <div className="flex justify-end gap-2">
            <button onClick={closeModal} className="px-3 py-1.5 text-sm text-gray-400 hover:text-white">Cancel</button>
            <button onClick={handleModalSubmit} className="px-3 py-1.5 text-sm bg-red-600 hover:bg-red-500 text-white rounded">Delete</button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

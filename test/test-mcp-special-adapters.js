/**
 * Pins src/mcp/adapters/specialAdapters.ts before it is split.
 *
 * The file is 17 independent adapter objects and had no test that named it, which is the state
 * the brief forbids before a split. This pins what a move could quietly change: the exact set of
 * exported adapters, each one's identity and capabilities, where it resolves its config for both
 * scopes, and the payload it builds for a fixed pair of servers - compared against a snapshot
 * recorded from the code as it behaves today.
 */
const assert = require('assert');
const path = require('path');

const repoRoot = path.join(__dirname, '..');
const special = require(path.join(repoRoot, 'out', 'mcp', 'adapters', 'specialAdapters.js'));
const { findServerById } = require(path.join(repoRoot, 'out', 'mcp', 'catalog.js'));

console.log('🧪 Testing the special MCP adapters...');

// 1. The exact set of exports
const EXPECTED_EXPORTS = [
  'agentPluginsAdapter',
  'amazonQAdapter',
  'antigravityPluginAdapter',
  'autoGenAdapter',
  'autoGptAdapter',
  'claudeCodeAdapter',
  'claudeCodePluginAdapter',
  'claudeDesktopAdapter',
  'codexAdapter',
  'continueAdapter',
  'copilotAdapter',
  'crewAiAdapter',
  'devinAdapter',
  'geminiCliAdapter',
  'junieAdapter',
  'kiroAdapter',
  'openCodeAdapter'
];
assert.deepStrictEqual(Object.keys(special).sort(), EXPECTED_EXPORTS, 'the exported adapter set changed');
console.log(`  ✓ ${EXPECTED_EXPORTS.length} adapters exported, same names as before`);

// 2. Identity and shape, per adapter
const EXPECTED_IDENTITY = {
  copilotAdapter: ['copilot', 'GitHub Copilot'],
  devinAdapter: ['devin', 'Devin'],
  claudeDesktopAdapter: ['claude-desktop', 'Claude Desktop'],
  continueAdapter: ['continue', 'Continue'],
  openCodeAdapter: ['opencode', 'OpenCode'],
  codexAdapter: ['codex', 'OpenAI Codex CLI'],
  claudeCodeAdapter: ['claude-code', 'Claude Code'],
  geminiCliAdapter: ['gemini-cli', 'Gemini CLI'],
  kiroAdapter: ['kiro', 'Kiro'],
  junieAdapter: ['junie', 'JetBrains / Junie'],
  amazonQAdapter: ['amazon-q', 'Amazon Q Developer'],
  antigravityPluginAdapter: ['antigravity-plugin', 'Anti-Gravity Plugin'],
  agentPluginsAdapter: ['agent-plugins', 'Agent Plugins 1.0 (portable)'],
  claudeCodePluginAdapter: ['claude-code-plugin', 'Claude Code Plugin'],
  crewAiAdapter: ['crewai', 'CrewAI'],
  autoGenAdapter: ['autogen', 'Microsoft AutoGen'],
  autoGptAdapter: ['autogpt', 'AutoGPT Platform']
};

for (const name of EXPECTED_EXPORTS) {
  const adapter = special[name];
  assert.strictEqual(typeof adapter, 'object', `${name} must stay an object`);
  const [id, displayName] = EXPECTED_IDENTITY[name];
  assert.strictEqual(adapter.id, id, `${name}.id changed`);
  assert.strictEqual(adapter.name, displayName, `${name}.name changed`);
  assert.strictEqual(typeof adapter.description, 'string', `${name}.description must stay a string`);
  assert.ok(adapter.description.length > 0, `${name}.description must not be empty`);
  assert.ok(adapter.capabilities, `${name}.capabilities is required`);
  assert.strictEqual(typeof adapter.capabilities.integrationMode, 'string', `${name} integration mode`);
  assert.ok(Array.isArray(adapter.capabilities.supportedScopes), `${name} supported scopes`);
  assert.strictEqual(typeof adapter.resolveTarget, 'function', `${name}.resolveTarget must stay a method`);
}
console.log('  ✓ every adapter keeps its id, name, description and capabilities');

// 3. resolveTarget for both scopes, against a recorded snapshot
const WORKSPACE = '/tmp/air-flutter-workspace';
const EXPECTED_TARGETS = {
  "agentPluginsAdapter": {
    "workspace": {
      "path": "/tmp/air-flutter-workspace/.agents/plugins/air-flutter/mcp.json",
      "format": "json",
      "label": "Workspace Agent Plugins package · .agents/plugins/air-flutter/mcp.json"
    },
    "global": {
      "path": "/tmp/air-flutter-workspace/.agents/plugins/air-flutter/mcp.json",
      "format": "json",
      "label": "Workspace Agent Plugins package · .agents/plugins/air-flutter/mcp.json"
    }
  },
  "amazonQAdapter": {
    "workspace": {
      "path": "/tmp/air-flutter-workspace/.amazonq/mcp.json",
      "format": "json",
      "label": "Workspace .amazonq/mcp.json"
    },
    "global": {
      "path": "/home/sandbox/.aws/amazonq/mcp.json",
      "format": "json",
      "label": "Global ~/.aws/amazonq/mcp.json"
    }
  },
  "antigravityPluginAdapter": {
    "workspace": {
      "path": "/tmp/air-flutter-workspace/.agents/plugins/air-flutter/mcp_config.json",
      "format": "json",
      "label": "Workspace Antigravity plugin · .agents/plugins/air-flutter/mcp_config.json"
    },
    "global": {
      "path": "/tmp/air-flutter-workspace/.agents/plugins/air-flutter/mcp_config.json",
      "format": "json",
      "label": "Workspace Antigravity plugin · .agents/plugins/air-flutter/mcp_config.json"
    }
  },
  "autoGenAdapter": {
    "workspace": {
      "path": "/tmp/air-flutter-workspace/.air-flutter/mcp/autogen_mcp.py",
      "format": "text",
      "label": "AutoGen Python integration template"
    },
    "global": {
      "path": "/tmp/air-flutter-workspace/.air-flutter/mcp/autogen_mcp.py",
      "format": "text",
      "label": "AutoGen Python integration template"
    }
  },
  "autoGptAdapter": {
    "workspace": {
      "path": "/tmp/air-flutter-workspace/.air-flutter/mcp/autogpt-setup.md",
      "format": "text",
      "label": "AutoGPT integration setup guide"
    },
    "global": {
      "path": "/tmp/air-flutter-workspace/.air-flutter/mcp/autogpt-setup.md",
      "format": "text",
      "label": "AutoGPT integration setup guide"
    }
  },
  "claudeCodeAdapter": {
    "workspace": {
      "path": "/tmp/air-flutter-workspace/.mcp.json",
      "format": "json",
      "label": "Workspace .mcp.json (project scope)"
    },
    "global": {
      "path": "/home/sandbox/.claude.json",
      "format": "json",
      "label": "Global ~/.claude.json (user scope)"
    }
  },
  "claudeCodePluginAdapter": {
    "workspace": {
      "path": "/tmp/air-flutter-workspace/air-flutter-plugin/.mcp.json",
      "format": "json",
      "label": "Workspace Claude Code plugin · air-flutter-plugin/.mcp.json"
    },
    "global": {
      "path": "/tmp/air-flutter-workspace/air-flutter-plugin/.mcp.json",
      "format": "json",
      "label": "Workspace Claude Code plugin · air-flutter-plugin/.mcp.json"
    }
  },
  "claudeDesktopAdapter": {
    "workspace": {
      "path": "/home/sandbox/.config/Claude/claude_desktop_config.json",
      "format": "json",
      "label": "Global claude_desktop_config.json"
    },
    "global": {
      "path": "/home/sandbox/.config/Claude/claude_desktop_config.json",
      "format": "json",
      "label": "Global claude_desktop_config.json"
    }
  },
  "codexAdapter": {
    "workspace": {
      "path": "/tmp/air-flutter-workspace/.codex/config.toml",
      "format": "toml",
      "label": "Workspace .codex/config.toml (trusted projects only)"
    },
    "global": {
      "path": "/home/sandbox/.codex/config.toml",
      "format": "toml",
      "label": "Global ~/.codex/config.toml"
    }
  },
  "continueAdapter": {
    "workspace": {
      "path": "/tmp/air-flutter-workspace/.continue/mcpServers/air-flutter.yaml",
      "format": "yaml",
      "label": "Workspace .continue/mcpServers/air-flutter.yaml"
    },
    "global": {
      "path": "/home/sandbox/.continue/mcpServers/air-flutter.yaml",
      "format": "yaml",
      "label": "Global ~/.continue/mcpServers/air-flutter.yaml"
    }
  },
  "copilotAdapter": {
    "workspace": {
      "path": "/tmp/air-flutter-workspace/.mcp.json",
      "format": "json",
      "label": "Workspace .mcp.json"
    },
    "global": {
      "path": "/home/sandbox/.copilot/mcp-config.json",
      "format": "json",
      "label": "Global ~/.copilot/mcp-config.json"
    }
  },
  "crewAiAdapter": {
    "workspace": {
      "path": "/tmp/air-flutter-workspace/.air-flutter/mcp/crewai_mcp.py",
      "format": "text",
      "label": "CrewAI Python integration template"
    },
    "global": {
      "path": "/tmp/air-flutter-workspace/.air-flutter/mcp/crewai_mcp.py",
      "format": "text",
      "label": "CrewAI Python integration template"
    }
  },
  "devinAdapter": {
    "workspace": {
      "path": "/tmp/air-flutter-workspace/.devin/mcp_config.json",
      "format": "json",
      "label": "Workspace .devin/mcp_config.json"
    },
    "global": {
      "path": "/home/sandbox/.config/devin/mcp_config.json",
      "format": "json",
      "label": "Global ~/.config/devin/mcp_config.json"
    }
  },
  "geminiCliAdapter": {
    "workspace": {
      "path": "/tmp/air-flutter-workspace/.gemini/settings.json",
      "format": "json",
      "label": "Workspace .gemini/settings.json"
    },
    "global": {
      "path": "/home/sandbox/.gemini/settings.json",
      "format": "json",
      "label": "Global ~/.gemini/settings.json"
    }
  },
  "junieAdapter": {
    "workspace": {
      "path": "/tmp/air-flutter-workspace/.junie/mcp/mcp.json",
      "format": "json",
      "label": "Workspace .junie/mcp/mcp.json"
    },
    "global": {
      "path": "/home/sandbox/.junie/mcp/mcp.json",
      "format": "json",
      "label": "Global ~/.junie/mcp/mcp.json"
    }
  },
  "kiroAdapter": {
    "workspace": {
      "path": "/tmp/air-flutter-workspace/.kiro/settings/mcp.json",
      "format": "json",
      "label": "Workspace .kiro/settings/mcp.json"
    },
    "global": {
      "path": "/home/sandbox/.kiro/settings/mcp.json",
      "format": "json",
      "label": "Global ~/.kiro/settings/mcp.json"
    }
  },
  "openCodeAdapter": {
    "workspace": {
      "path": "/tmp/air-flutter-workspace/opencode.json",
      "format": "json",
      "label": "Workspace opencode.json"
    },
    "global": {
      "path": "/home/sandbox/.config/opencode/opencode.json",
      "format": "json",
      "label": "Global ~/.config/opencode/opencode.json"
    }
  }
};

for (const name of EXPECTED_EXPORTS) {
  const adapter = special[name];
  const workspace = adapter.resolveTarget('workspace', WORKSPACE);
  const global = adapter.resolveTarget('global', WORKSPACE);
  const recorded = EXPECTED_TARGETS[name];
  assert.deepStrictEqual(
    { workspace, global },
    recorded,
    `${name} resolves its config to a different place than before`
  );
}
console.log('  ✓ every adapter resolves the same workspace and global targets as before');

// 4. buildConfigPayload against a fixed pair of servers
const servers = [findServerById('flutter-dart-mcp'), findServerById('supabase-mcp')].filter(Boolean);
assert.strictEqual(servers.length, 2, 'the catalog fixture must resolve two servers');
const EXPECTED_PAYLOADS = {
  "agentPluginsAdapter": {
    "$schema": "https://agent-plugins.org/schemas/1.0.0/mcp.schema.json",
    "mcpServers": {
      "flutter-dart-mcp": {
        "type": "stdio",
        "command": "dart",
        "args": [
          "mcp-server"
        ]
      },
      "supabase-mcp": {
        "type": "stdio",
        "command": "npx",
        "args": [
          "-y",
          "@supabase/mcp-server-supabase@latest",
          "--read-only"
        ]
      }
    }
  },
  "amazonQAdapter": {
    "mcpServers": {
      "flutter-dart-mcp": {
        "command": "dart",
        "args": [
          "mcp-server"
        ]
      },
      "supabase-mcp": {
        "command": "npx",
        "args": [
          "-y",
          "@supabase/mcp-server-supabase@latest",
          "--read-only"
        ]
      }
    }
  },
  "antigravityPluginAdapter": {
    "mcpServers": {
      "flutter-dart-mcp": {
        "command": "dart",
        "args": [
          "mcp-server"
        ]
      },
      "supabase-mcp": {
        "command": "npx",
        "args": [
          "-y",
          "@supabase/mcp-server-supabase@latest",
          "--read-only"
        ]
      }
    }
  },
  "autoGenAdapter": null,
  "autoGptAdapter": null,
  "claudeCodeAdapter": {
    "mcpServers": {
      "flutter-dart-mcp": {
        "type": "stdio",
        "command": "dart",
        "args": [
          "mcp-server"
        ]
      },
      "supabase-mcp": {
        "type": "stdio",
        "command": "npx",
        "args": [
          "-y",
          "@supabase/mcp-server-supabase@latest",
          "--read-only"
        ]
      }
    }
  },
  "claudeCodePluginAdapter": {
    "mcpServers": {
      "flutter-dart-mcp": {
        "type": "stdio",
        "command": "dart",
        "args": [
          "mcp-server"
        ]
      },
      "supabase-mcp": {
        "type": "stdio",
        "command": "npx",
        "args": [
          "-y",
          "@supabase/mcp-server-supabase@latest",
          "--read-only"
        ]
      }
    }
  },
  "claudeDesktopAdapter": {
    "mcpServers": {
      "flutter-dart-mcp": {
        "command": "dart",
        "args": [
          "mcp-server"
        ]
      },
      "supabase-mcp": {
        "command": "npx",
        "args": [
          "-y",
          "@supabase/mcp-server-supabase@latest",
          "--read-only"
        ]
      }
    }
  },
  "codexAdapter": {
    "mcp_servers": {
      "flutter-dart-mcp": {
        "command": "dart",
        "args": [
          "mcp-server"
        ]
      },
      "supabase-mcp": {
        "command": "npx",
        "args": [
          "-y",
          "@supabase/mcp-server-supabase@latest",
          "--read-only"
        ]
      }
    }
  },
  "continueAdapter": {
    "name": "Air Flutter MCP servers",
    "version": "1.0.0",
    "schema": "v1",
    "mcpServers": [
      {
        "name": "flutter-dart-mcp",
        "command": "dart",
        "args": [
          "mcp-server"
        ]
      },
      {
        "name": "supabase-mcp",
        "command": "npx",
        "args": [
          "-y",
          "@supabase/mcp-server-supabase@latest",
          "--read-only"
        ]
      }
    ]
  },
  "copilotAdapter": {
    "mcpServers": {
      "flutter-dart-mcp": {
        "type": "stdio",
        "command": "dart",
        "args": [
          "mcp-server"
        ]
      },
      "supabase-mcp": {
        "type": "stdio",
        "command": "npx",
        "args": [
          "-y",
          "@supabase/mcp-server-supabase@latest",
          "--read-only"
        ]
      }
    }
  },
  "crewAiAdapter": null,
  "devinAdapter": {
    "mcpServers": {
      "flutter-dart-mcp": {
        "command": "dart",
        "args": [
          "mcp-server"
        ]
      },
      "supabase-mcp": {
        "command": "npx",
        "args": [
          "-y",
          "@supabase/mcp-server-supabase@latest",
          "--read-only"
        ]
      }
    }
  },
  "geminiCliAdapter": {
    "mcpServers": {
      "flutter-dart-mcp": {
        "command": "dart",
        "args": [
          "mcp-server"
        ]
      },
      "supabase-mcp": {
        "command": "npx",
        "args": [
          "-y",
          "@supabase/mcp-server-supabase@latest",
          "--read-only"
        ]
      }
    }
  },
  "junieAdapter": {
    "mcpServers": {
      "flutter-dart-mcp": {
        "command": "dart",
        "args": [
          "mcp-server"
        ]
      },
      "supabase-mcp": {
        "command": "npx",
        "args": [
          "-y",
          "@supabase/mcp-server-supabase@latest",
          "--read-only"
        ]
      }
    }
  },
  "kiroAdapter": {
    "mcpServers": {
      "flutter-dart-mcp": {
        "command": "dart",
        "args": [
          "mcp-server"
        ]
      },
      "supabase-mcp": {
        "command": "npx",
        "args": [
          "-y",
          "@supabase/mcp-server-supabase@latest",
          "--read-only"
        ]
      }
    }
  },
  "openCodeAdapter": {
    "mcp": {
      "flutter-dart-mcp": {
        "type": "local",
        "command": [
          "dart",
          "mcp-server"
        ],
        "enabled": true
      },
      "supabase-mcp": {
        "type": "local",
        "command": [
          "npx",
          "-y",
          "@supabase/mcp-server-supabase@latest",
          "--read-only"
        ],
        "enabled": true
      }
    }
  }
};

for (const name of EXPECTED_EXPORTS) {
  const adapter = special[name];
  if (typeof adapter.buildConfigPayload !== 'function') {
    assert.strictEqual(EXPECTED_PAYLOADS[name], null, `${name} gained a buildConfigPayload`);
    continue;
  }
  const payload = adapter.buildConfigPayload(servers, {});
  assert.deepStrictEqual(payload, EXPECTED_PAYLOADS[name], `${name} builds a different payload than before`);
}
console.log('  ✓ every adapter builds the same config payload as before');

console.log('✅ Special MCP adapters pinned');

export type ScriptLanguage =
  | 'python'
  | 'powershell'
  | 'javascript'
  | 'bash'
  | 'java'
  | 'csharp'
  | 'c'
  | 'cpp'
  | 'go'
  | 'rust'
  | 'ruby'
  | 'php';

export interface ScriptLanguageSpec {
  id: ScriptLanguage;
  label: string;
  ext: string;
  requires: string;
  template: string;
}

export const SCRIPT_LANGUAGES: ScriptLanguageSpec[] = [
  {
    id: 'python',
    label: 'Python 3',
    ext: '.py',
    requires: 'python3 (or python on Windows)',
    template: `import json, datetime, platform

result = {
    "language": "python",
    "received": payload,
    "topic": topic,
    "host": platform.node(),
    "time": datetime.datetime.utcnow().isoformat() + "Z",
}
print(json.dumps(result))`,
  },
  {
    id: 'powershell',
    label: 'PowerShell',
    ext: '.ps1',
    requires: 'pwsh or powershell.exe',
    template: `[PSCustomObject]@{
  language = "powershell"
  received = $payload
  topic    = $topic
  host     = [Environment]::MachineName
  time     = (Get-Date).ToString("o")
} | ConvertTo-Json -Depth 4`,
  },
  {
    id: 'javascript',
    label: 'JavaScript (Node.js)',
    ext: '.mjs',
    requires: 'node',
    template: `import os from 'node:os';

console.log(JSON.stringify({
  language: 'javascript',
  received: payload,
  topic,
  host: os.hostname(),
  time: new Date().toISOString(),
}));`,
  },
  {
    id: 'bash',
    label: 'Bash / Shell',
    ext: '.sh',
    requires: 'bash (or sh)',
    template: `echo "Hello from bash on $(hostname)!"
echo "Input JSON: $MSG_JSON"`,
  },
  {
    id: 'java',
    label: 'Java',
    ext: '.java',
    requires: 'javac + java (JDK 11+)',
    template: `import java.io.*;
import java.nio.charset.StandardCharsets;

public class Main {
    public static void main(String[] args) throws Exception {
        String input = new String(System.in.readAllBytes(), StandardCharsets.UTF_8);
        System.out.println("Hello from Java! Input length=" + input.length());
        System.out.println(input);
    }
}`,
  },
  {
    id: 'csharp',
    label: 'C# (.NET)',
    ext: '.cs',
    requires: 'dotnet SDK (or dotnet-script)',
    template: `using System;

string input = Console.In.ReadToEnd();
Console.WriteLine($"Hello from C#! Host={Environment.MachineName}");
Console.WriteLine(input);`,
  },
  {
    id: 'c',
    label: 'C (gcc)',
    ext: '.c',
    requires: 'gcc',
    template: `#include <stdio.h>

int main(void) {
    char buf[4096];
    size_t n = fread(buf, 1, sizeof(buf) - 1, stdin);
    buf[n] = '\\0';
    printf("Hello from C! Input bytes=%zu\\n%s\\n", n, buf);
    return 0;
}`,
  },
  {
    id: 'cpp',
    label: 'C++ (g++)',
    ext: '.cpp',
    requires: 'g++',
    template: `#include <iostream>
#include <sstream>
#include <string>

int main() {
    std::ostringstream ss;
    ss << std::cin.rdbuf();
    std::string input = ss.str();
    std::cout << "Hello from C++! Input bytes=" << input.size() << "\\n" << input << std::endl;
    return 0;
}`,
  },
  {
    id: 'go',
    label: 'Go',
    ext: '.go',
    requires: 'go',
    template: `package main

import (
    "encoding/json"
    "fmt"
    "io"
    "os"
)

func main() {
    raw, _ := io.ReadAll(os.Stdin)
    var msg map[string]any
    _ = json.Unmarshal(raw, &msg)
    out, _ := json.Marshal(map[string]any{
        "language": "go",
        "received": msg["payload"],
        "topic":    msg["topic"],
    })
    fmt.Println(string(out))
}`,
  },
  {
    id: 'rust',
    label: 'Rust',
    ext: '.rs',
    requires: 'rustc',
    template: `use std::io::{self, Read};

fn main() {
    let mut input = String::new();
    let _ = io::stdin().read_to_string(&mut input);
    println!("Hello from Rust! Input bytes={}", input.len());
    println!("{}", input);
}`,
  },
  {
    id: 'ruby',
    label: 'Ruby',
    ext: '.rb',
    requires: 'ruby',
    template: `require 'json'
puts JSON.generate({
  language: 'ruby',
  received: payload,
  topic: topic,
  time: Time.now.utc.iso8601
})`,
  },
  {
    id: 'php',
    label: 'PHP',
    ext: '.php',
    requires: 'php',
    template: `<?php
echo json_encode([
    'language' => 'php',
    'received' => $payload,
    'topic' => $topic,
    'time' => gmdate('c'),
]);`,
  },
];

export function getScriptLanguageSpec(id: string): ScriptLanguageSpec {
  return SCRIPT_LANGUAGES.find((l) => l.id === id) || SCRIPT_LANGUAGES[0];
}

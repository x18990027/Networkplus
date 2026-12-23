#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
manifest="$HOME/Library/Application Support/Google/Chrome/NativeMessagingHosts/local.network_plusplus.json"
runtime="$HOME/Library/Application Support/Network++/connector"
if [ -f "$manifest" ]; then
  registered="$(/usr/bin/plutil -extract path raw -o - "$manifest")"
  if [ "$registered" = "$runtime/host.py" ]; then
    source_dir="$(/usr/bin/plutil -extract source raw -o - "$runtime/config.json")"
    if [ -d "$source_dir" ] && [ ! "$source_dir" -ef "$PWD/native" ]; then
      echo "已注册的连接器来自另一份插件，未更改。"
      exit 1
    fi
    rm -f "$runtime/host.py" "$runtime/config.json" "$runtime/RouteIndex.class"
    rmdir "$runtime" 2>/dev/null || true
  elif [ ! "$registered" -ef "$PWD/native/networkpp" ] && [ "$registered" != "$PWD/native/host.py" ] && [ ! "$registered" -ef "$PWD/native/host.py" ]; then
    echo "Chrome 注册的是另一份插件，未更改。请使用对应目录的卸载脚本。"
    exit 1
  fi
  rm "$manifest"
fi
rm -f native/config.json native/RouteIndex.class
if [ ! -f native/networkpp ]; then rm -rf "native/Network++ Focus.app"; fi
echo "已卸载本机连接器，已保留项目配置和浏览器扩展。"

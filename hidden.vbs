' Menjalankan server tanpa jendela CMD (0 = tersembunyi)
Set sh = CreateObject("WScript.Shell")
sh.CurrentDirectory = CreateObject("Scripting.FileSystemObject").GetParentFolderName(WScript.ScriptFullName)
sh.Run "cmd /c node server.js > data\server.log 2>&1", 0, False
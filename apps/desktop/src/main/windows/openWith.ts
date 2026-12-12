import { basename, extname } from 'node:path';
import type { Application } from '../openWith';
import { powershell } from './powershell';

// The shell's own list, the one behind Explorer's "Open with".
const ASSOCIATIONS = `
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;

public static class SortaAssoc {
  [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
  static extern int SHAssocEnumHandlers(string extension, int filter, out IEnumAssocHandlers handlers);

  [DllImport("shlwapi.dll", CharSet = CharSet.Unicode)]
  static extern int AssocQueryString(int flags, int what, string assoc, string verb,
    System.Text.StringBuilder result, ref int length);

  [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = false)]
  static extern void SHCreateItemFromParsingName(string path, IntPtr bind, ref Guid iid,
    [MarshalAs(UnmanagedType.Interface)] out IShellItem item);

  [ComImport, Guid("43826d1e-e718-42ee-bc55-a1e261c37bfe"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IShellItem {
    void BindToHandler(IntPtr bind, ref Guid handler, ref Guid iid,
      [MarshalAs(UnmanagedType.Interface)] out IDataObject result);
  }

  [ComImport, Guid("973810ae-9599-4b88-9e4d-6ee98c9552da"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IEnumAssocHandlers {
    [PreserveSig] int Next(int count, out IAssocHandler handler, out int fetched);
  }

  [ComImport, Guid("F04061AC-1659-4a3f-A954-775AA57FC083"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAssocHandler {
    [PreserveSig] int GetName([MarshalAs(UnmanagedType.LPWStr)] out string name);
    [PreserveSig] int GetUIName([MarshalAs(UnmanagedType.LPWStr)] out string name);
    [PreserveSig] int GetIconLocation([MarshalAs(UnmanagedType.LPWStr)] out string path, out int index);
    [PreserveSig] int IsRecommended();
    [PreserveSig] int MakeDefault([MarshalAs(UnmanagedType.LPWStr)] string description);
    [PreserveSig] int Invoke(IDataObject data);
  }

  // Applications registered for the type ("recommended"), not every program.
  static IEnumerable<IAssocHandler> Handlers(string extension) {
    IEnumAssocHandlers handlers;
    Marshal.ThrowExceptionForHR(SHAssocEnumHandlers(extension, 1, out handlers));
    IAssocHandler handler;
    int fetched;
    while (handlers.Next(1, out handler, out fetched) == 0 && fetched == 1) yield return handler;
  }

  public static List<string[]> List(string extension) {
    var found = new List<string[]>();
    foreach (var handler in Handlers(extension)) {
      string id, label;
      if (handler.GetName(out id) == 0 && handler.GetUIName(out label) == 0)
        found.Add(new[] { id, label });
    }
    return found;
  }

  // The friendly name of the default application, or nothing.
  public static string Default(string extension) {
    var name = new System.Text.StringBuilder(512);
    int length = name.Capacity;
    return AssocQueryString(0, 4, extension, "open", name, ref length) == 0 ? name.ToString() : "";
  }

  public static bool Open(string extension, string id, string path) {
    foreach (var handler in Handlers(extension)) {
      string name;
      if (handler.GetName(out name) != 0 || name != id) continue;
      Guid itemId = typeof(IShellItem).GUID;
      IShellItem item;
      SHCreateItemFromParsingName(path, IntPtr.Zero, ref itemId, out item);
      Guid asData = new Guid("B8C0BD9F-ED24-455c-83E6-D5390C4FE8C4");
      Guid dataId = typeof(IDataObject).GUID;
      IDataObject data;
      item.BindToHandler(IntPtr.Zero, ref asData, ref dataId, out data);
      Marshal.ThrowExceptionForHR(handler.Invoke(data));
      return true;
    }
    return false;
  }
}
'@
$extension = $env:SORTA_EXTENSION
if ($env:SORTA_APP) {
  $id, $path = $env:SORTA_APP, $env:SORTA_PATH
  # What gets started inherits the environment.
  Remove-Item Env:SORTA_SCRIPT, Env:SORTA_EXTENSION, Env:SORTA_APP, Env:SORTA_PATH
  if (-not [SortaAssoc]::Open($extension, $id, $path)) { exit 2 }
} else {
  $default = [SortaAssoc]::Default($extension)
  $apps = @([SortaAssoc]::List($extension) | ForEach-Object {
    @{ id = $_[0]; name = $_[1]; isDefault = $_[1] -eq $default }
  })
  ConvertTo-Json -Compress -InputObject $apps
}
`;

interface Listed {
  id: string;
  name: string;
  isDefault: boolean;
}

/** Installed applications registered for this file's type, the default one first. */
export async function applicationsFor(path: string): Promise<Application[]> {
  const extension = extname(basename(path).replace(/[. ]+$/, ''));
  if (!extension) return [];
  const values = { SORTA_EXTENSION: extension };
  const listed = JSON.parse(await powershell(ASSOCIATIONS, values)) as Listed[];
  return listed
    .sort((a, b) => Number(b.isDefault) - Number(a.isDefault))
    .map((app) => ({
      ...app,
      open: async () => {
        await powershell(ASSOCIATIONS, { ...values, SORTA_APP: app.id, SORTA_PATH: path });
      },
    }));
}

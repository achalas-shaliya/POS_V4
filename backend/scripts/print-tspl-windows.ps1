param(
  [Parameter(Mandatory = $true)]
  [string]$PrinterName
)

$raw = [Console]::In.ReadToEnd()
if ([string]::IsNullOrEmpty($raw)) {
  throw "TSPL payload is empty"
}

$source = @"
using System;
using System.Runtime.InteropServices;
using System.Text;

public static class UsbRawPrinter
{
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public class DocInfo
  {
    [MarshalAs(UnmanagedType.LPWStr)] public string pDocName;
    [MarshalAs(UnmanagedType.LPWStr)] public string pOutputFile;
    [MarshalAs(UnmanagedType.LPWStr)] public string pDataType;
  }

  [DllImport("winspool.drv", SetLastError = true, CharSet = CharSet.Unicode)]
  public static extern bool OpenPrinter(string pPrinterName, out IntPtr hPrinter, IntPtr pDefault);

  [DllImport("winspool.drv", SetLastError = true, CharSet = CharSet.Unicode)]
  public static extern bool ClosePrinter(IntPtr hPrinter);

  [DllImport("winspool.drv", SetLastError = true, CharSet = CharSet.Unicode)]
  public static extern bool StartDocPrinter(IntPtr hPrinter, int level, [In] DocInfo pDocInfo);

  [DllImport("winspool.drv", SetLastError = true)]
  public static extern bool EndDocPrinter(IntPtr hPrinter);

  [DllImport("winspool.drv", SetLastError = true)]
  public static extern bool StartPagePrinter(IntPtr hPrinter);

  [DllImport("winspool.drv", SetLastError = true)]
  public static extern bool EndPagePrinter(IntPtr hPrinter);

  [DllImport("winspool.drv", SetLastError = true)]
  public static extern bool WritePrinter(IntPtr hPrinter, byte[] pBytes, int count, out int written);

  public static void Print(string printerName, byte[] payload)
  {
    IntPtr printer;
    if (!OpenPrinter(printerName, out printer, IntPtr.Zero))
      throw new Exception("Cannot open printer queue: " + printerName);

    try
    {
      var doc = new DocInfo {
        pDocName = "POS QR Sticker",
        pOutputFile = null,
        pDataType = "RAW"
      };
      if (!StartDocPrinter(printer, 1, doc))
        throw new Exception("Cannot start RAW document");
      if (!StartPagePrinter(printer))
        throw new Exception("Cannot start printer page");

      int written;
      if (!WritePrinter(printer, payload, payload.Length, out written) || written != payload.Length)
        throw new Exception("RAW write failed");

      EndPagePrinter(printer);
      EndDocPrinter(printer);
    }
    finally
    {
      ClosePrinter(printer);
    }
  }
}
"@

Add-Type -TypeDefinition $source -Language CSharp
[UsbRawPrinter]::Print($PrinterName, [Encoding]::ASCII.GetBytes($raw))

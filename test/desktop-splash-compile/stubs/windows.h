// Minimal Win32 surface used by the generated desktop splash header.
// It exists so `g++ -fsyntax-only` can prove the generated C++ parses and
// type-checks on a Linux machine without the Windows SDK. It is not a
// reimplementation: only the names the generated code touches are declared.

#ifndef AIR_FLUTTER_STUB_WINDOWS_H_
#define AIR_FLUTTER_STUB_WINDOWS_H_

#include <cstddef>

typedef void* HWND;
typedef void* HDC;
typedef void* HBRUSH;
typedef void* HINSTANCE;
typedef void* HGLOBAL;
typedef void* HANDLE;
typedef void* HICON;
typedef unsigned long ULONG_PTR;
typedef long LRESULT;
typedef unsigned int UINT;
typedef unsigned long DWORD;
typedef unsigned long long WPARAM;
typedef long long LPARAM;
typedef int BOOL;
typedef unsigned int COLORREF;

#define TRUE 1
#define CALLBACK
#define APIENTRY
#define FALSE 0
#define S_OK 0
#define GMEM_MOVEABLE 0x0002
#define IDC_ARROW ((const wchar_t*)32512)
#define CS_HREDRAW 0x0002
#define CS_VREDRAW 0x0001
#define WS_POPUP 0x80000000L
#define WS_EX_TOOLWINDOW 0x00000080L
#define SW_SHOWNOACTIVATE 4
#define SPI_GETWORKAREA 0x0030
#define SM_CXSCREEN 0
#define SM_CYSCREEN 1
#define LOGPIXELSX 88
#define ERROR_CLASS_ALREADY_EXISTS 1410L
#define WM_PAINT 0x000F
#define WM_ERASEBKGND 0x0014
#define RGB(r, g, b) ((COLORREF)((r) | ((g) << 8) | ((b) << 16)))

struct RECT {
  long left;
  long top;
  long right;
  long bottom;
};

struct PAINTSTRUCT {
  HDC hdc;
};

struct WNDCLASS {
  UINT style;
  LRESULT (*lpfnWndProc)(HWND, UINT, WPARAM, LPARAM);
  int cbClsExtra;
  int cbWndExtra;
  HINSTANCE hInstance;
  HICON hIcon;
  void* hCursor;
  HBRUSH hbrBackground;
  const wchar_t* lpszMenuName;
  const wchar_t* lpszClassName;
};

typedef LRESULT (*WNDPROC)(HWND, UINT, WPARAM, LPARAM);

void* LoadCursor(void* instance, const wchar_t* name);
HINSTANCE GetModuleHandle(const wchar_t* name);
HBRUSH CreateSolidBrush(COLORREF colour);
unsigned short RegisterClass(const WNDCLASS* window_class);
DWORD GetLastError();
BOOL SystemParametersInfo(UINT action, UINT param, void* value, UINT flags);
int GetSystemMetrics(int index);
HWND CreateWindowEx(DWORD ex_style, const wchar_t* class_name, const wchar_t* title,
                    DWORD style, int x, int y, int width, int height, HWND parent,
                    void* menu, HINSTANCE instance, void* param);
BOOL ShowWindow(HWND window, int command);
BOOL UpdateWindow(HWND window);
BOOL DestroyWindow(HWND window);
LRESULT DefWindowProc(HWND window, UINT message, WPARAM wparam, LPARAM lparam);
HDC BeginPaint(HWND window, PAINTSTRUCT* paint);
BOOL GetClientRect(HWND window, RECT* area);
int FillRect(HDC dc, const RECT* area, HBRUSH brush);
BOOL DeleteObject(void* object);
BOOL EndPaint(HWND window, const PAINTSTRUCT* paint);
HGLOBAL GlobalAlloc(UINT flags, size_t bytes);
void* GlobalLock(HGLOBAL memory);
BOOL GlobalUnlock(HGLOBAL memory);
HGLOBAL GlobalFree(HGLOBAL memory);
HDC GetDC(HWND window);
int ReleaseDC(HWND window, HDC dc);
int GetDeviceCaps(HDC dc, int index);

#endif  // AIR_FLUTTER_STUB_WINDOWS_H_

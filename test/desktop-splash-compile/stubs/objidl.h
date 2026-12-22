// Stub for the COM stream interface the generated splash decodes the logo from.

#ifndef AIR_FLUTTER_STUB_OBJIDL_H_
#define AIR_FLUTTER_STUB_OBJIDL_H_

#include "windows.h"

struct IStream {
  virtual unsigned long Release() = 0;

 protected:
  virtual ~IStream() = default;
};

typedef long HRESULT_stub;

HRESULT_stub CreateStreamOnHGlobal(HGLOBAL memory, BOOL delete_on_release,
                                   IStream** stream);

#endif  // AIR_FLUTTER_STUB_OBJIDL_H_

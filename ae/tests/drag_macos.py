#!/usr/bin/env python3
import ctypes
import sys
import time

class CGPoint(ctypes.Structure):
    _fields_ = [('x', ctypes.c_double), ('y', ctypes.c_double)]

cg = ctypes.CDLL('/System/Library/Frameworks/CoreGraphics.framework/CoreGraphics')
cg.CGEventCreateMouseEvent.restype = ctypes.c_void_p
cg.CGEventCreateMouseEvent.argtypes = [ctypes.c_void_p, ctypes.c_uint32, CGPoint, ctypes.c_uint32]
cg.CGEventPost.argtypes = [ctypes.c_uint32, ctypes.c_void_p]
cg.CFRelease.argtypes = [ctypes.c_void_p]
cg.CGEventSetIntegerValueField.argtypes = [ctypes.c_void_p, ctypes.c_uint32, ctypes.c_int64]

def post(kind, x, y):
    event = cg.CGEventCreateMouseEvent(None, kind, CGPoint(x, y), 0)
    if not event:
        raise RuntimeError('Could not create mouse event')
    if kind in (1, 2):
        cg.CGEventSetIntegerValueField(event, 1, 1)
    cg.CGEventPost(1, event)
    cg.CFRelease(event)

x1, y1, x2, y2 = map(float, sys.argv[1:5])
post(1, x1, y1)
time.sleep(0.15)
for i in range(1, 13):
    post(6, x1 + (x2 - x1) * i / 12, y1 + (y2 - y1) * i / 12)
    time.sleep(0.025)
post(2, x2, y2)

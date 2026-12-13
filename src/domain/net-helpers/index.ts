/* eslint-disable @typescript-eslint/no-var-requires */
/* eslint-disable no-async-promise-executor */
import { INetHelpers } from './net-helpers-interface'

import { execFile } from 'child_process'
import { parseArpTable } from '../device-discovery'

export class NetHelpers implements INetHelpers {
  /**
   * LAN addresses from the neighbour table. No sockets and no subnet fan-out:
   * the previous implementation asked local-devices for the LAN, which opens a TCP
   * socket to every address in the subnet at once (65,533 on a /16) and aborted the
   * extension host. One child process, capped to a single /24 worth of rows.
   */
  async FindLanDevices(): Promise<Array<string>> {
    for (const [command, args] of [['ip', ['neigh']], ['arp', ['-a']]] as Array<[string, string[]]>) {
      try {
        const stdout = await new Promise<string>((resolve, reject) => {
          execFile(command, args, { timeout: 3000, maxBuffer: 1024 * 1024 }, (error, out) =>
            error ? reject(error) : resolve(String(out || ''))
          )
        })
        const rows = Array.from(parseArpTable(stdout).keys())
        if (rows.length > 0) {
          return rows.slice(0, 254)
        }
      } catch {
        // try the next tool
      }
    }
    return []
  }
}

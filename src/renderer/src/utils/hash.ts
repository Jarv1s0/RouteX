import SparkMD5 from 'spark-md5'

export function getHash(name: string): string {
  return SparkMD5.hash(name)
}

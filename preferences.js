// Embedded previews and privacy settings can block even reading localStorage.
const dashboardPrefs = (() => {
  const temporary = new Map()
  function get(key){
    if(temporary.has(key)) return temporary.get(key)
    try{return localStorage.getItem(key)}catch{return null}
  }
  function set(key,value){
    try{
      localStorage.setItem(key,value)
      temporary.delete(key)
      return true
    }catch{
      temporary.set(key,value)
      return false
    }
  }
  return {get,set}
})()

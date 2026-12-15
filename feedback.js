;(()=>{
  const form=$('#feedbackForm')
  const subject=$('#feedbackSubject')
  const details=$('#feedbackDetails')
  const steps=$('#issueSteps')
  const status=$('#feedbackStatus')
  const types=document.querySelectorAll('#feedbackType button')
  const stars=form.querySelectorAll('[name=rating]')
  let issue=false

  function message(){
    const kind=issue?'Issue':'Feedback'
    const rating=form.elements.rating.value
    const meta=[kind,$('#feedbackArea').value]
    if(!issue && rating)meta.push(rating+'/5 stars')
    let body=details.value.trim()
    if(issue && steps.value.trim())body+='\n\nSteps to reproduce\n'+steps.value.trim()
    const title=subject.value.trim()
    const header=meta.join(' · ')
    return {header,title,body,text:[header,title,body].join('\n\n')}
  }

  function render(){
    const {header,title,body}=message()
    $('#feedbackMeta').textContent=header
    $('#previewSubject').textContent=title||'Your subject'
    $('#previewBody').textContent=body||'Your message will appear here.'
    $('#feedbackCount').textContent=details.value.length+' / '+details.maxLength
    const rating=Number(form.elements.rating.value)
    stars.forEach(star=>star.parentElement.classList.toggle('rated',Number(star.value)<=rating))
    $('#ratingLabel').textContent=['','Very poor','Poor','Fair','Good','Excellent'][rating]
    for(const field of [subject,details]){
      field.setCustomValidity(field.value && !field.value.trim()?'Please enter more than spaces.':'')
    }
    status.textContent=''
  }

  for(const button of types)button.onclick=()=>{
    issue=button.dataset.kind==='issue'
    for(const type of types)type.setAttribute('aria-pressed',type===button)
    $('#feedbackRating').hidden=issue
    $('#issueStepsLabel').hidden=!issue
    subject.placeholder=issue?'Summarize the issue':'Summarize your feedback'
    $('#feedbackPrompt').textContent=issue?'What went wrong?':'What could we improve?'
    details.placeholder=issue?'What happened, and what did you expect?':'Describe your experience or suggest a change.'
    render()
  }
  form.oninput=render
  form.onreset=()=>setTimeout(render,0)
  form.onsubmit=event=>{
    event.preventDefault()
    const {header,title,body}=message()
    const url=new URL('https://github.com/arijit-rapai-sarkar/weather-io-2.0/issues/new')
    url.searchParams.set('title',title)
    url.searchParams.set('body',header+'\n\n'+body)
    window.open(url.href,'_blank','noopener,noreferrer')
    status.textContent='Finish submitting on GitHub. If the tab did not open, allow pop-ups and try again.'
  }
  $('#copyFeedback').onclick=async()=>{
    if(!form.reportValidity())return
    try{
      await navigator.clipboard.writeText(message().text)
      status.textContent='Message copied.'
    }catch{
      status.textContent='Clipboard unavailable. Select the preview to copy it or use Download.'
    }
  }
  $('#downloadFeedback').onclick=()=>{
    if(!form.reportValidity())return
    const link=document.createElement('a')
    link.href=URL.createObjectURL(new Blob([message().text],{type:'text/plain;charset=utf-8'}))
    link.download=issue?'weatheriq-issue.txt':'weatheriq-feedback.txt'
    link.click()
    setTimeout(()=>URL.revokeObjectURL(link.href),1000)
    status.textContent='Download requested.'
  }
  render()
})()

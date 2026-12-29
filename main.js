(function(){
  var EMAIL='omskylimited@yahoo.co.uk', WA='447453278554';
  var t=document.querySelector('.nav-toggle'), nav=document.getElementById('nav');
  t.addEventListener('click',function(){var o=nav.classList.toggle('open');t.setAttribute('aria-expanded',o)});
  nav.addEventListener('click',function(e){if(e.target.tagName==='A'){nav.classList.remove('open');t.setAttribute('aria-expanded','false')}});
  document.getElementById('year').textContent=new Date().getFullYear();

  // preselect service from links like data-service="Quote Check"
  document.querySelectorAll('[data-service]').forEach(function(a){a.addEventListener('click',function(){document.getElementById('f-service').value=a.dataset.service})});

  var f=document.getElementById('quote-form'), err=document.getElementById('form-error');
  function collect(){
    var d={name:f.name.value.trim(),phone:f.phone.value.trim(),email:f.email.value.trim(),area:f.area.value.trim(),service:f.service.value,message:f.message.value.trim()};
    var miss=[];if(!d.name)miss.push('name');if(!d.phone)miss.push('phone');if(!d.message)miss.push('a few details about the job');
    if(miss.length){err.textContent='Please add your '+miss.join(', ')+'.';err.hidden=false;return null}
    err.hidden=true;return d;
  }
  function body(d){return 'Name: '+d.name+'\nPhone: '+d.phone+(d.email?'\nEmail: '+d.email:'')+(d.area?'\nTown / postcode: '+d.area:'')+'\nService: '+d.service+'\n\n'+d.message}
  f.addEventListener('submit',function(e){e.preventDefault();var d=collect();if(!d)return;
    location.href='mailto:'+EMAIL+'?subject='+encodeURIComponent('Quote request: '+d.service+' - '+d.name)+'&body='+encodeURIComponent(body(d)+'\n\n(I will attach a few photos of the space.)')});
  document.getElementById('wa-send').addEventListener('click',function(){var d=collect();if(!d)return;
    window.open('https://wa.me/'+WA+'?text='+encodeURIComponent('Hi Om & Sky Limited, quote request.\n'+body(d)),'_blank','noopener')});

  var reviewToggle=document.getElementById('reviews-toggle'), reviewButton=reviewToggle.querySelector('button');
  var extraReviews=[].slice.call(document.querySelectorAll('.review-extra'));
  extraReviews.forEach(function(c){c.hidden=true});
  reviewToggle.hidden=false;
  reviewButton.addEventListener('click',function(){
    var open=reviewButton.getAttribute('aria-expanded')!=='true';
    extraReviews.forEach(function(c){c.hidden=!open});
    reviewButton.setAttribute('aria-expanded',String(open));
    reviewButton.textContent=open?'Show fewer reviews':'Show more reviews';
    if(open && extraReviews[0]) extraReviews[0].focus({preventScroll:true});
    if(open && extraReviews[0]) extraReviews[0].scrollIntoView({block:'nearest'});
    if(!open) reviewButton.focus({preventScroll:true});
  });

  var lb=document.getElementById('lightbox'), lbi=lb.querySelector('img');
  document.querySelectorAll('.gallery button').forEach(function(b){b.addEventListener('click',function(){lbi.src=b.dataset.full;lbi.alt=b.querySelector('img').alt;lb.hidden=false})});
  lb.addEventListener('click',function(e){if(e.target!==lbi)lb.hidden=true});
  document.addEventListener('keydown',function(e){if(e.key==='Escape')lb.hidden=true});
})();
